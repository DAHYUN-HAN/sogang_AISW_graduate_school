from datetime import timedelta
from urllib.error import URLError
from uuid import uuid4

import pytest
from sqlalchemy import select

from app import fcm, push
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
from app.models.notification import Notification, NotificationSetting, PushDelivery, PushToken
from app.models.post import Post
from app.models.post_extension import PostSuggestion
from app.models.user import User
from app.notifications import create_notification
from app.routers import comments as comments_router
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


def _enqueue_intake_with_fcm(db):
    users, post = _records(db)
    token = PushToken(user_id=users["admin"].id, token="example-native-fcm:registration", platform="android", provider="fcm")
    db.add(token)
    dispatch = enqueue_council_push(
        db, event_type=SUGGESTION_INTAKE, post_id=post.id,
        actor_id=users["owner"].id, author_id=users["owner"].id, body="새 건의사항",
    )
    return users, post, token, dispatch


def test_mixed_provider_intake_sends_once_and_only_expo_has_receipts(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
    expo_messages = []
    fcm_messages = []

    def fake_expo(url, payload):
        if url == push.EXPO_PUSH_URL:
            expo_messages.extend(payload)
            return {"data": [{"status": "ok", "id": "expo-ticket"}]}
        assert payload == {"ids": ["expo-ticket"]}
        return {"data": {"expo-ticket": {"status": "error", "details": {"error": "InvalidCredentials"}}}}

    def fake_fcm(token, title, body, data):
        fcm_messages.append((token, title, body, data))
        return fcm.FcmOutcome("accepted", message_id="projects/example/messages/fcm-accepted")

    monkeypatch.setattr(push, "_post_json", fake_expo)
    monkeypatch.setattr(fcm, "send_fcm", fake_fcm)
    with api.session() as db:
        users, post, token, dispatch = _enqueue_intake_with_fcm(db)
        _add_token(db, users["admin"])
        db.commit()
        run_managed_pushes(db)
        run_managed_pushes(db)
        assert len(expo_messages) == 1
        assert expo_messages[0]["to"] == f"ExpoPushToken[{users['admin'].id}]"
        assert fcm_messages == [(token.token, dispatch.title, dispatch.body, {"notification_type": "council", "post_id": post.id})]

        recipient = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        deliveries = {
            row.provider: row
            for row in db.scalars(select(PushDelivery).where(PushDelivery.managed_push_recipient_id == recipient.id))
        }
        assert (recipient.status, recipient.reason) == ("sent", None)
        accepted = deliveries["fcm"]
        assert (accepted.status, accepted.ticket_id, accepted.token_snapshot) == ("accepted", None, "")
        assert accepted.receipt_checked_at is None
        deliveries["expo"].updated_at = utc_now() - timedelta(minutes=6)
        db.commit()
        assert push.sync_push_receipts(db, managed_only=True) == {"checked": 1, "delivered": 0, "failed": 1}
        assert (recipient.status, recipient.reason) == ("accepted", None)
        assert accepted.receipt_checked_at is None


@pytest.mark.parametrize(
    ("outcome", "recipient_status", "error_code"),
    [
        (fcm.FcmOutcome("failed", "provider_setup_required"), "failed", "provider_setup_required"),
        (fcm.FcmOutcome("unknown"), "unknown", "outcome_unknown"),
    ],
)
def test_fcm_intake_records_failure_or_unknown_without_resending(api, monkeypatch, outcome, recipient_status, error_code):
    monkeypatch.setattr(push.settings, "expo_push_enabled", False)
    monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
    calls = []

    def fake_fcm(token, *_args):
        calls.append(token)
        return outcome

    monkeypatch.setattr(push, "_post_json", lambda *_args: pytest.fail("FCM must not call Expo"))
    monkeypatch.setattr(fcm, "send_fcm", fake_fcm)
    with api.session() as db:
        _users, _post, token, dispatch = _enqueue_intake_with_fcm(db)
        db.commit()
        run_managed_pushes(db)
        run_managed_pushes(db)
        recipient = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        delivery = db.scalar(select(PushDelivery).where(PushDelivery.managed_push_recipient_id == recipient.id))
        assert calls == [token.token]
        assert (recipient.status, recipient.reason) == (recipient_status, error_code)
        assert (delivery.status, delivery.error_code, delivery.error_message) == ("failed", error_code, None)
        assert (delivery.attempt_count, delivery.token_snapshot, token.is_active) == (1, "", True)


@pytest.mark.parametrize("changed", [None, "owner", "token"])
def test_fcm_unregistered_deactivates_only_still_matching_device(api, monkeypatch, changed):
    monkeypatch.setattr(push.settings, "expo_push_enabled", False)
    monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
    with api.session() as db:
        users, _post, token, dispatch = _enqueue_intake_with_fcm(db)
        db.flush()
        token_id = token.id
        owner_id = users["owner"].id
        db.commit()

        send_claimed = push.send_fcm_delivery
        calls = []

        def transfer_before_send(*args):
            if changed:
                with api.session() as updated:
                    current = updated.get(PushToken, token_id)
                    if changed == "owner":
                        current.user_id = owner_id
                    else:
                        current.token = "example-native-fcm:replacement"
                    updated.commit()
            return send_claimed(*args)

        def fake_fcm(raw_token, *_args):
            calls.append(raw_token)
            return fcm.FcmOutcome("failed", "device_not_registered")

        monkeypatch.setattr(push, "send_fcm_delivery", transfer_before_send)
        monkeypatch.setattr(fcm, "send_fcm", fake_fcm)
        run_managed_pushes(db)
        assert db.get(PushToken, token_id, populate_existing=True).is_active == bool(changed)
        recipient = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        assert recipient.reason == ("ineligible" if changed else "device_not_registered")
        assert len(calls) == (0 if changed else 1)


def test_fcm_device_does_not_fall_back_to_expo_when_fcm_is_disabled(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    monkeypatch.setattr(push.settings, "fcm_send_enabled", False)
    monkeypatch.setattr(push, "_post_json", lambda *_args: pytest.fail("A native FCM token must not be sent to Expo"))
    monkeypatch.setattr(fcm, "send_fcm", lambda *_args: pytest.fail("Disabled FCM must not try to send"))
    with api.session() as db:
        _users, _post, _token, dispatch = _enqueue_intake_with_fcm(db)
        db.commit()
        run_managed_pushes(db)
        recipient = db.scalar(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id))
        assert (recipient.status, recipient.reason) == ("skipped", "provider_disabled")
        assert db.scalar(select(PushDelivery).where(PushDelivery.managed_push_recipient_id == recipient.id)) is None


def _create_ordinary_fcm_notification(db):
    users, post = _records(db)
    owner = users["owner"]
    token = PushToken(user_id=owner.id, token="example-native-fcm:notice", platform="android", provider="fcm")
    db.add(token)
    db.commit()
    notice = create_notification(
        db, user_id=owner.id, actor_id=None, notification_type="notice", post_id=post.id,
        message="새 공지가 등록되었어요",
    )
    return users, token, notice


def test_ordinary_notification_api_only_queues_fcm_and_worker_sends_once(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", False)
    monkeypatch.setattr(push.settings, "fcm_send_enabled", False)
    calls = []

    def fake_fcm(token, title, body, data):
        calls.append((token, title, body, data))
        return fcm.FcmOutcome("accepted", message_id="projects/example/messages/fcm-accepted")

    monkeypatch.setattr(push, "_post_json", lambda *_args: pytest.fail("Disabled Expo must not receive a send"))
    monkeypatch.setattr(fcm, "send_fcm", fake_fcm)
    with api.session() as db:
        _users, token, notice = _create_ordinary_fcm_notification(db)
        assert calls == []
        db.commit()
        delivery = db.scalars(select(PushDelivery)).one()
        assert (delivery.provider, delivery.status, delivery.attempt_count) == ("fcm", "pending", 0)
        assert delivery.notification_id == notice.id

        monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
        push.run_ordinary_fcm_pushes(db)
        push.run_ordinary_fcm_pushes(db)
        assert calls == [(token.token, "AI·SW CAMPUS", notice.message, {
            "notification_id": notice.id, "notification_type": "notice", "post_id": notice.post_id, "event_id": None,
        })]
        assert (delivery.provider, delivery.status, delivery.attempt_count) == ("fcm", "accepted", 1)
        assert (delivery.token_snapshot, delivery.ticket_id, delivery.error_message) == ("", None, None)
        assert push.sync_push_receipts(db) == {"checked": 0, "delivered": 0, "failed": 0}


def test_ordinary_fcm_enqueue_rolls_back_with_notification(api, monkeypatch):
    monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
    monkeypatch.setattr(fcm, "send_fcm", lambda *_args: pytest.fail("An uncommitted notification must not be sent"))
    with api.session() as db:
        _create_ordinary_fcm_notification(db)
        db.rollback()
        push.run_ordinary_fcm_pushes(db)
        assert not db.scalars(select(Notification)).all()
        assert not db.scalars(select(PushDelivery)).all()


def test_comment_endpoint_queues_native_fcm_without_calling_provider(api, monkeypatch):
    monkeypatch.setattr(push.settings, "expo_push_enabled", False)
    monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
    monkeypatch.setattr(comments_router, "create_notification", create_notification)
    monkeypatch.setattr(fcm, "send_fcm", lambda *_args: pytest.fail("A public API route must not access FCM"))
    with api.session() as db:
        post = db.get(Post, 3)
        db.add(PushToken(user_id=post.author_id, token="example-native-fcm:comment", platform="android", provider="fcm"))
        db.commit()

    response = api.client.post("/api/posts/3/comments", headers=api.headers["other"], json={"content": "새 댓글"})
    assert response.status_code == 200, response.text
    with api.session() as db:
        delivery, notice = db.execute(select(PushDelivery, Notification).join(
            Notification, Notification.id == PushDelivery.notification_id,
        )).one()
        assert (delivery.provider, delivery.status, delivery.attempt_count) == ("fcm", "pending", 0)
        assert (notice.notification_type, notice.post_id) == ("comment", 3)


def test_ordinary_fcm_reassignment_and_disabled_sender_are_not_retried(api, monkeypatch):
    monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
    monkeypatch.setattr(fcm, "send_fcm", lambda *_args: pytest.fail("An ineligible device must not be sent to FCM"))
    with api.session() as db:
        users, token, _notice = _create_ordinary_fcm_notification(db)
        token_id, new_owner = token.id, users["other"].id
        db.commit()
        send_claimed = push.send_fcm_delivery

        def transfer_before_send(*args):
            with api.session() as updated:
                updated.get(PushToken, token_id).user_id = new_owner
                updated.commit()
            return send_claimed(*args)

        monkeypatch.setattr(push, "send_fcm_delivery", transfer_before_send)
        push.run_ordinary_fcm_pushes(db)
        rejected = db.scalars(select(PushDelivery)).one()
        assert (rejected.status, rejected.error_code) == ("failed", "ineligible")

        create_notification(
            db, user_id=token.user_id, actor_id=None, notification_type="event",
            message="캠퍼스 일정이 등록되었어요",
        )
        db.commit()
        monkeypatch.setattr(push.settings, "fcm_send_enabled", False)
        push.run_ordinary_fcm_pushes(db)
        monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
        push.run_ordinary_fcm_pushes(db)
        assert list(db.scalars(select(PushDelivery.error_code).order_by(PushDelivery.id))) == ["ineligible", "provider_disabled"]


def test_interrupted_ordinary_fcm_send_is_unknown_without_resending(api, monkeypatch):
    monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
    calls = []

    def interrupted(token, *_args):
        calls.append(token)
        raise RuntimeError("worker interrupted")

    monkeypatch.setattr(fcm, "send_fcm", interrupted)
    with api.session() as db:
        _users, token, _notice = _create_ordinary_fcm_notification(db)
        db.commit()
        with pytest.raises(RuntimeError, match="interrupted"):
            push.run_ordinary_fcm_pushes(db)
        delivery = db.scalars(select(PushDelivery)).one()
        assert (delivery.status, delivery.attempt_count) == ("pending", 1)
        delivery.updated_at = utc_now() - timedelta(minutes=16)
        db.commit()
        push.run_ordinary_fcm_pushes(db)
        assert (delivery.status, delivery.error_code, delivery.attempt_count) == ("failed", "outcome_unknown", 1)
        assert calls == [token.token]


def test_never_claimed_ordinary_fcm_expiration_does_not_send_stale_alert(api, monkeypatch):
    monkeypatch.setattr(push.settings, "fcm_send_enabled", True)
    monkeypatch.setattr(fcm, "send_fcm", lambda *_args: pytest.fail("An expired notification must not be sent to FCM"))
    with api.session() as db:
        _create_ordinary_fcm_notification(db)
        db.commit()
        delivery = db.scalars(select(PushDelivery)).one()
        delivery.created_at = utc_now() - timedelta(minutes=16)
        db.commit()
        assert push.run_ordinary_fcm_pushes(db)["expired"] == 1
        assert (delivery.status, delivery.error_code, delivery.attempt_count) == ("failed", "delivery_expired", 0)
