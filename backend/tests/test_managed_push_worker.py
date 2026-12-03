from datetime import timedelta
from urllib.error import URLError
from uuid import uuid4

import pytest
from sqlalchemy import select

from app import push
from app.errors import AppException
from app.managed_push import (
    MUTUAL_AID_RESULT,
    SUGGESTION_INTAKE,
    SUGGESTION_RESULT,
    cancel_pending_policy_pushes,
    enqueue_council_push,
    enqueue_manual_push,
    get_push_policy,
    run_managed_pushes,
)
from app.models.managed_push import ManagedPushDispatch, ManagedPushPolicy, ManagedPushPolicyTarget, ManagedPushRecipient
from app.models.notification import NotificationSetting, PushDelivery, PushToken
from app.models.post import Post
from app.models.post_extension import PostSuggestion
from app.models.user import User
from app.security import utc_now


def _records(db):
    users = {row.username: row for row in db.scalars(select(User))}
    post = db.scalar(select(Post).order_by(Post.id))
    return users, post


def _add_token(db, user):
    db.add(PushToken(user_id=user.id, token=f"ExpoPushToken[{user.id}]", platform="android"))


def test_automatic_case_is_claimed_before_older_manual_broadcast(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent = []

    def provider_response(_url, messages):
        sent.extend(messages)
        return {"data": [{"status": "ok", "id": "example-ticket"} for _ in messages]}

    monkeypatch.setattr(push, "_post_json", provider_response)
    with api.session() as db:
        users, post = _records(db)
        _add_token(db, users["owner"])
        _add_token(db, users["admin"])
        manual, _created = enqueue_manual_push(
            db, actor_id=users["admin"].id, title="안내", body="단체 발송",
            audience="selected", user_ids=[users["owner"].id], request_id=str(uuid4()),
        )
        enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        db.commit()
        run_managed_pushes(db, limit=1)
        assert [message["body"] for message in sent] == ["새 건의사항"]
        assert manual.status == "queued"


def test_enqueued_case_rolls_back_with_post_transaction(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent = []
    monkeypatch.setattr(push, "_post_json", lambda url, messages: sent.extend(messages))
    with api.session() as db:
        users, post = _records(db)
        _add_token(db, users["admin"])
        db.commit()
        enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        assert not sent
        db.rollback()
        run_managed_pushes(db)
        assert not sent


def test_policy_change_cancels_queued_case_even_when_reenabled(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent = []
    monkeypatch.setattr(push, "_post_json", lambda url, messages: sent.extend(messages))
    with api.session() as db:
        users, post = _records(db)
        dispatch = enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        _add_token(db, users["admin"])
        db.commit()
        policy = db.get(ManagedPushPolicy, SUGGESTION_INTAKE)
        policy.enabled = False
        policy.revision += 1
        cancel_pending_policy_pushes(db, policy.event_type, policy.revision)
        db.commit()
        policy.enabled = True
        policy.revision += 1
        db.commit()
        run_managed_pushes(db)
        assert not sent
        assert dispatch.status == "skipped"
        assert dispatch.reason in {"policy_disabled", "policy_changed"}


def test_case_history_omits_actor_and_keeps_only_count_after_recipient_deletion(api):
    with api.session() as db:
        users, post = _records(db)
        dispatch = enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        assert dispatch.created_by is None
        assert dispatch.recipient_count == 1
        db.delete(users["admin"])
        db.commit()
        run_managed_pushes(db)
        assert dispatch.recipient_count == 1
        assert dispatch.reason == "no_recipients"
        assert db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id)) is None


def test_result_rechecks_recipient_preference_at_claim(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent = []
    monkeypatch.setattr(push, "_post_json", lambda url, messages: sent.extend(messages))
    with api.session() as db:
        users, post = _records(db)
        recipient = users["owner"]
        db.add(PostSuggestion(post_id=post.id, status="answered", revision=3))
        _add_token(db, recipient)
        dispatch = enqueue_council_push(
            db, event_type=SUGGESTION_RESULT, post_id=post.id,
            actor_id=users["admin"].id, author_id=recipient.id, body="답변 등록", event_revision=3,
        )
        db.commit()
        setting = db.scalar(select(NotificationSetting).where(NotificationSetting.user_id == recipient.id))
        if setting is None:
            db.add(NotificationSetting(user_id=recipient.id, notify_council=False))
        else:
            setting.notify_council = False
        db.commit()
        run_managed_pushes(db)
        record = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        assert (record.status, record.reason) == ("skipped", "opted_out")
        assert not sent


def test_newer_result_supersedes_queued_push(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent = []
    monkeypatch.setattr(push, "_post_json", lambda url, messages: sent.extend(messages))
    with api.session() as db:
        users, post = _records(db)
        recipient = users["owner"]
        _add_token(db, recipient)
        db.add(PostSuggestion(post_id=post.id, status="answered", revision=4))
        dispatch = enqueue_council_push(
            db, event_type=SUGGESTION_RESULT, post_id=post.id,
            actor_id=users["admin"].id, author_id=recipient.id, body="답변 등록", event_revision=3,
        )
        db.commit()
        run_managed_pushes(db)
        record = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        assert (record.status, record.reason) == ("skipped", "superseded")
        assert not sent


def test_ambiguous_send_is_recorded_without_retry(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    requests = []

    def timeout(_url, messages):
        requests.append(messages)
        raise URLError("secret raw error")

    monkeypatch.setattr(push, "_post_json", timeout)
    with api.session() as db:
        users, post = _records(db)
        _add_token(db, users["admin"])
        dispatch = enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        db.commit()
        run_managed_pushes(db)
        run_managed_pushes(db)
        record = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        delivery = db.scalar(select(PushDelivery).where(PushDelivery.managed_push_recipient_id == record.id))
        assert len(requests) == 1
        assert (record.status, record.reason) == ("unknown", "outcome_unknown")
        assert delivery.error_code == "outcome_unknown"
        assert delivery.error_message is None
        assert delivery.token_snapshot == ""


def test_manual_retry_is_idempotent_and_reused_key_must_match(api):
    with api.session() as db:
        users, _ = _records(db)
        fields = dict(
            actor_id=users["admin"].id, title="Campus", body="Announcement",
            audience="selected", user_ids=[users["owner"].id], request_id="a-fixed-request",
        )
        first, created = enqueue_manual_push(db, **fields)
        db.commit()
        assert created
        replay, created = enqueue_manual_push(db, **fields)
        assert (replay.id, created) == (first.id, False)
        with pytest.raises(AppException, match="already"):
            enqueue_manual_push(db, **{**fields, "body": "Different announcement"})


def test_manual_validates_new_selected_users_but_allows_replay_after_deactivation(api):
    with api.session() as db:
        users, _ = _records(db)
        fields = dict(
            actor_id=users["admin"].id, title="Campus", body="Announcement",
            audience="selected", user_ids=[users["owner"].id], request_id="a-fixed-request",
        )
        first, _ = enqueue_manual_push(db, **fields)
        db.commit()
        users["owner"].is_active = False
        db.commit()
        replay, created = enqueue_manual_push(db, **fields)
        assert (replay.id, created) == (first.id, False)
        with pytest.raises(AppException) as invalid:
            enqueue_manual_push(db, **{**fields, "request_id": "new-request"})
        assert (invalid.value.status_code, invalid.value.code) == (422, "INVALID_PUSH_RECIPIENTS")


def test_receipt_expiry_does_not_resend_or_store_provider_error_text(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    requests = []

    def fake_provider(url, payload):
        requests.append((url, payload))
        return {"data": [{"status": "ok", "id": "expo-ticket"}]}

    monkeypatch.setattr(push, "_post_json", fake_provider)
    with api.session() as db:
        users, post = _records(db)
        _add_token(db, users["admin"])
        dispatch = enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        db.commit()
        run_managed_pushes(db)
        record = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        delivery = db.scalar(select(PushDelivery).where(PushDelivery.managed_push_recipient_id == record.id))
        delivery.created_at = utc_now() - timedelta(days=2)
        db.commit()
        push.sync_push_receipts(db, managed_only=True)
        assert len(requests) == 1
        assert delivery.error_code == "receipt_unavailable"
        assert record.status == "unknown"


def test_accepted_ticket_and_failed_receipt_have_separate_sanitized_states(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)

    def fake_provider(url, _payload):
        if url == push.EXPO_PUSH_URL:
            return {"data": [{"status": "ok", "id": "expo-ticket"}]}
        return {"data": {"expo-ticket": {
            "status": "error", "message": "token value", "details": {"error": "DeviceNotRegistered"},
        }}}

    monkeypatch.setattr(push, "_post_json", fake_provider)
    with api.session() as db:
        users, post = _records(db)
        admin = users["admin"]
        _add_token(db, admin)
        dispatch = enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        db.commit()
        run_managed_pushes(db)
        record = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        delivery = db.scalar(select(PushDelivery).where(PushDelivery.managed_push_recipient_id == record.id))
        assert record.status == "sent"
        delivery.updated_at = utc_now() - timedelta(minutes=6)
        db.commit()
        push.sync_push_receipts(db, managed_only=True)
        assert (record.status, record.reason) == ("failed", "device_not_registered")
        assert delivery.error_message is None
        assert not db.get(PushToken, delivery.push_token_id).is_active


def test_interrupted_worker_does_not_retry_an_unrecorded_provider_response(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    calls = []

    def worker_crash_after_send(_url, payload):
        calls.extend(payload)
        raise RuntimeError("local worker interrupted")

    monkeypatch.setattr(push, "_post_json", worker_crash_after_send)
    with api.session() as db:
        users, post = _records(db)
        _add_token(db, users["admin"])
        dispatch = enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        db.commit()
        with pytest.raises(RuntimeError, match="interrupted"):
            run_managed_pushes(db)
        record = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        assert record.status == "sending"
        record.updated_at = utc_now() - timedelta(minutes=16)
        db.commit()
        assert run_managed_pushes(db)["recovered"] == 1
        assert (record.status, record.reason) == ("unknown", "outcome_unknown")
        assert len(calls) == 1


def test_managed_delivery_excludes_unrecognized_platform_metadata(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent = []

    def fake_provider(_url, payload):
        sent.extend(payload)
        return {"data": [{"status": "ok", "id": "expo-ticket"}]}

    monkeypatch.setattr(push, "_post_json", fake_provider)
    with api.session() as db:
        users, post = _records(db)
        admin = users["admin"]
        _add_token(db, admin)
        db.add(PushToken(user_id=admin.id, token="ExpoPushToken[invalid]", platform="unrecognized-value"))
        enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        db.commit()
        run_managed_pushes(db)
        assert [message["to"] for message in sent] == [f"ExpoPushToken[{admin.id}]"]
        assert list(db.scalars(select(PushDelivery.platform))) == ["android"]


@pytest.mark.parametrize(
    ("changes", "first_status", "sent_bodies"),
    [
        pytest.param(
            [{"status": "rejected", "rejection_reason": "Edited reason"}],
            "sent",
            ["상조회 신청이 반려되었어요"],
            id="reason-edit-keeps-original-result",
        ),
        pytest.param(
            [{"status": "processing"}], "skipped", [], id="return-to-processing",
        ),
        pytest.param(
            [{"status": "completed"}, {"status": "rejected", "rejection_reason": "New reason"}],
            "skipped",
            ["상조회 신청이 반려되었어요"],
            id="only-most-recent-result",
        ),
    ],
)
def test_mutual_aid_worker_sends_current_outcome_after_review_edits(api, monkeypatch, changes, first_status, sent_bodies):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent = []

    def fake_provider(_url, payload):
        sent.extend(payload)
        return {"data": [{"status": "ok", "id": "expo-ticket"}]}

    monkeypatch.setattr(push, "_post_json", fake_provider)
    with api.session() as db:
        users, post = _records(db)
        _add_token(db, users["owner"])
        post_id = post.id
        db.commit()

    path = f"/api/posts/{post_id}/mutual-aid"
    initial = {"status": "rejected", "rejection_reason": "Original reason"}
    for revision, payload in enumerate([initial, *changes]):
        response = api.client.put(
            path, json={**payload, "expected_revision": revision}, headers=api.headers["admin"],
        )
        assert response.status_code == 200, response.text

    with api.session() as db:
        run_managed_pushes(db)
        first = db.scalars(
            select(ManagedPushRecipient)
            .join(ManagedPushDispatch, ManagedPushDispatch.id == ManagedPushRecipient.dispatch_id)
            .where(ManagedPushDispatch.event_type == MUTUAL_AID_RESULT, ManagedPushDispatch.event_revision == 1)
        ).one()
        assert (first.status, first.reason) == (first_status, "superseded" if first_status == "skipped" else None)
    assert [message["body"] for message in sent] == sent_bodies


def test_selected_member_worker_rejects_admin_enqueued_by_an_older_api(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent = []

    def fake_provider(_url, payload):
        sent.extend(payload)
        return {"data": [{"status": "ok", "id": "expo-ticket"} for _ in payload]}

    monkeypatch.setattr(push, "_post_json", fake_provider)
    with api.session() as db:
        users, post = _records(db)
        member = users["other"]
        admin = users["admin"]
        policy = get_push_policy(db, SUGGESTION_INTAKE)
        policy.audience = "selected_members"
        db.add(ManagedPushPolicyTarget(event_type=policy.event_type, user_id=member.id))
        _add_token(db, member)
        _add_token(db, admin)
        db.flush()
        dispatch = enqueue_council_push(
            db, event_type=SUGGESTION_INTAKE, post_id=post.id,
            actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
        )
        stale_recipient = ManagedPushRecipient(dispatch_id=dispatch.id, user_id=admin.id)
        db.add(stale_recipient)
        db.commit()
        run_managed_pushes(db)
        assert [message["to"] for message in sent] == [f"ExpoPushToken[{member.id}]"]
        assert (stale_recipient.status, stale_recipient.reason) == ("skipped", "ineligible")
