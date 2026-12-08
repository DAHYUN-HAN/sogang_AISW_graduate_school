from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select, update

from app import push, rate_limit
from app.managed_push import enqueue_council_push, run_managed_pushes
from app.models.board import Board
from app.models.managed_push import ManagedPushDispatch, ManagedPushRecipient
from app.models.notification import PushDelivery, PushToken
from app.models.post import Post
from app.models.user import User
from app.security import utc_now


def test_push_policy_requires_an_admin_and_rejects_stale_or_invalid_updates(api):
    root = "/api/admin/push"
    admin = api.headers["admin"]
    assert api.client.get(f"{root}/policies").status_code == 401
    assert api.client.get(f"{root}/policies", headers=api.headers["owner"]).status_code == 403
    policies = api.client.get(f"{root}/policies", headers=admin)
    assert policies.status_code == 200, policies.text
    assert len(policies.json()["data"]) == 4
    policy = next(item for item in policies.json()["data"] if item["event_type"] == "suggestion_intake")
    assert policy["enabled"] is True
    assert policy["audience"] == "active_admins"
    path = f"{root}/policies/suggestion_intake"
    update = {"enabled": True, "audience": "selected_admins", "admin_ids": [3], "revision": policy["revision"]}
    denied = api.client.put(path, headers=admin, json={**update, "admin_ids": [1]})
    assert denied.status_code == 422
    saved = api.client.put(path, headers=admin, json=update)
    assert saved.status_code == 200, saved.text
    assert saved.json()["data"]["admin_ids"] == [3]
    assert saved.json()["data"]["recipient_ids"] == [3]
    assert saved.json()["data"]["revision"] == policy["revision"] + 1
    stale = api.client.put(path, headers=admin, json=update)
    assert stale.status_code == 409 and stale.json()["code"] == "PUSH_POLICY_CONFLICT"
    audit = api.client.get("/api/admin/audit-logs?action=push.policy.update", headers=admin).json()["data"]
    assert len(audit) == 1
    assert audit[0]["details"]["event_type"] == "suggestion_intake"


def test_push_policy_returns_current_recipient_names_for_get_save_and_unchanged_save(api):
    policies_path = "/api/admin/push/policies"
    save_path = f"{policies_path}/suggestion_intake"
    admin = api.headers["admin"]
    request = {
        "enabled": True,
        "audience": "selected_members",
        "recipient_ids": [2, 1],
        "revision": 0,
    }

    empty = api.client.get(policies_path, headers=admin).json()["data"]
    assert all(item["recipients"] == [] for item in empty)

    saved = api.client.put(save_path, headers=admin, json=request)
    assert saved.status_code == 200, saved.text
    data = saved.json()["data"]
    assert data["admin_ids"] == data["recipient_ids"] == [1, 2]
    assert data["recipients"] == [{"id": 1, "nickname": "Owner"}, {"id": 2, "nickname": "Other"}]

    with api.session() as db:
        db.get(User, 2).nickname = "Renewed account"
        db.commit()

    listed = api.client.get(policies_path, headers=admin).json()["data"]
    selected = next(item for item in listed if item["event_type"] == "suggestion_intake")
    assert selected["recipient_ids"] == [1, 2]
    assert selected["recipients"] == [{"id": 1, "nickname": "Owner"}, {"id": 2, "nickname": "Renewed account"}]
    assert selected["revision"] == data["revision"]

    unchanged = api.client.put(save_path, headers=admin, json={**request, "revision": data["revision"]})
    assert unchanged.status_code == 200, unchanged.text
    assert unchanged.json()["data"] == selected

    audit = api.client.get("/api/admin/audit-logs?action=push.policy.update", headers=admin).json()["data"]
    assert [entry["details"] for entry in audit] == [{
        "event_type": "suggestion_intake",
        "before": {"enabled": True, "audience": "active_admins", "revision": 0, "recipient_count": 0},
        "after": {"enabled": True, "audience": "selected_members", "revision": 1, "recipient_count": 2},
    }]


def test_selected_members_policy_rejects_inactive_accounts_and_conflicting_aliases(api):
    with api.session() as db:
        db.get(User, 2).is_active = False
        db.commit()
    admin = api.headers["admin"]
    path = "/api/admin/push/policies/suggestion_intake"
    fields = {"enabled": True, "audience": "selected_members", "revision": 0}
    denied = api.client.put(path, headers=admin, json={**fields, "recipient_ids": [2]})
    assert denied.status_code == 422
    assert denied.json()["code"] == "INVALID_PUSH_RECIPIENTS"
    mismatch = api.client.put(path, headers=admin, json={**fields, "recipient_ids": [1], "admin_ids": [3]})
    assert mismatch.status_code == 422
    assert mismatch.json()["code"] == "INVALID_PUSH_RECIPIENTS"
    wrong_event = api.client.put(
        "/api/admin/push/policies/suggestion_result", headers=admin, json={**fields, "recipient_ids": [1]},
    )
    assert wrong_event.status_code == 422
    assert wrong_event.json()["code"] == "INVALID_PUSH_AUDIENCE"

    audience = "/api/admin/push/audience?kind=all"
    assert api.client.get(f"{audience}&recipient_id=1", headers=api.headers["owner"]).status_code == 403
    exact = api.client.get(f"{audience}&recipient_id=1", headers=admin)
    assert exact.status_code == 200 and [row["id"] for row in exact.json()["data"]] == [1]
    inactive = api.client.get(f"{audience}&recipient_id=2", headers=admin)
    assert inactive.status_code == 200 and inactive.json()["data"] == []


@pytest.mark.parametrize(
    ("board_type", "read_permission", "sent_to", "reason"),
    [
        ("mutual_aid", "user", ["ExpoPushToken[other]"], None),
        ("suggestion", "user", ["ExpoPushToken[other]"], None),
        ("suggestion", "admin", [], "case_unavailable"),
    ],
)
def test_intake_push_selected_member_preserves_existing_member_permissions(
    api, monkeypatch, board_type, read_permission, sent_to, reason,
):
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    attempts = []

    def provider_response(url, payload):
        assert url == push.EXPO_PUSH_URL
        attempts.extend(payload)
        return {"data": [{"status": "ok", "id": "fixture-ticket"} for _ in payload]}

    monkeypatch.setattr(push, "_post_json", provider_response)
    event_type = f"{board_type}_intake"
    policies = "/api/admin/push/policies"
    admin = api.headers["admin"]
    response = api.client.put(
        f"{policies}/{event_type}", headers=admin,
        json={"enabled": True, "audience": "selected_members", "recipient_ids": [1, 2], "revision": 0},
    )
    assert response.status_code == 200, response.text
    assert response.json()["data"]["recipient_ids"] == response.json()["data"]["admin_ids"] == [1, 2]
    saved = next(row for row in api.client.get(policies, headers=admin).json()["data"] if row["event_type"] == event_type)
    assert saved["audience"] == "selected_members" and saved["recipient_ids"] == [1, 2]
    with api.session() as db:
        board = Board(
            name="Council intake", slug=f"selected-member-{board_type}", category="council",
            board_type=board_type, read_permission="user", write_permission="user",
        )
        db.add(board)
        db.flush()
        post = Post(board_id=board.id, author_id=1, title="Sensitive title", content="Sensitive body")
        db.add(post)
        db.add_all([
            PushToken(user_id=1, token="ExpoPushToken[actor]", platform="android"),
            PushToken(user_id=2, token="ExpoPushToken[other]", platform="android"),
            PushToken(user_id=3, token="ExpoPushToken[admin]", platform="ios"),
        ])
        db.flush()
        post_id = post.id
        dispatch = enqueue_council_push(
            db, event_type=event_type, post_id=post_id, actor_id=1, author_id=1, body="새 요청이 접수되었어요",
        )
        db.commit()
        assert dispatch.recipient_count == 1
        board.read_permission = read_permission
        db.commit()
        run_managed_pushes(db)
        recipient = db.scalars(select(ManagedPushRecipient).where(ManagedPushRecipient.dispatch_id == dispatch.id)).one()
        assert recipient.user_id == 2 and recipient.reason == reason
        assert db.get(User, 2).role == "user"
    assert [message["to"] for message in attempts] == sent_to
    assert all(message["data"]["post_id"] == post_id and "Sensitive" not in str(message) for message in attempts)
    member = api.headers["other"]
    assert api.client.get(policies, headers=member).status_code == 403
    assert api.client.get(f"/api/posts/{post_id}", headers=member).status_code == (200 if sent_to else 404)


def test_manual_push_records_selected_members_and_reuses_the_request_id(api, monkeypatch):
    monkeypatch.setattr(rate_limit.settings, "rate_limit_enabled", False)
    root = "/api/admin/push"
    admin = api.headers["admin"]
    payload = {
        "title": "앱 운영 안내",
        "body": "게시글과 연결되지 않은 안내예요.",
        "audience": "selected",
        "user_ids": [1, 2],
        "request_id": str(uuid4()),
    }
    assert api.client.post(f"{root}/manual", headers=api.headers["owner"], json=payload).status_code == 403
    created = api.client.post(f"{root}/manual", headers=admin, json=payload)
    assert created.status_code == 200, created.text
    item = created.json()["data"]
    assert item["event_type"] == "manual"
    assert item["post_id"] is None
    assert item["actor_nickname"] == "Admin"
    assert item["counts"]["recipients"] == 2
    replay = api.client.post(f"{root}/manual", headers=admin, json=payload)
    assert replay.status_code == 200, replay.text
    assert replay.json()["data"]["id"] == item["id"]
    changed = api.client.post(f"{root}/manual", headers=admin, json={**payload, "body": "다른 안내"})
    assert changed.status_code == 409, changed.text
    history = api.client.get(f"{root}/history?event_type=manual", headers=admin).json()["data"]
    assert [row["id"] for row in history] == [item["id"]]
    detail = api.client.get(f"{root}/history/{item['id']}", headers=admin)
    assert detail.status_code == 200, detail.text
    assert {row["user_id"] for row in detail.json()["data"]["recipients"]} == {1, 2}
    assert "token_snapshot" not in detail.text and "error_message" not in detail.text
    audit = api.client.get("/api/admin/audit-logs?action=push.manual.enqueue", headers=admin).json()["data"]
    assert len(audit) == 1


def test_push_history_reports_per_device_results_and_redacts_provider_errors(api, monkeypatch):
    monkeypatch.setattr(rate_limit.settings, "rate_limit_enabled", False)
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)

    def provider_response(url, _payload):
        if url == push.EXPO_PUSH_URL:
            return {"data": [
                {"status": "ok", "id": "private-expo-ticket"},
                {"status": "error", "message": "private-provider-error", "details": {"error": "DeviceNotRegistered"}},
            ]}
        return {"data": {"private-expo-ticket": {"status": "ok"}}}

    monkeypatch.setattr(push, "_post_json", provider_response)
    with api.session() as db:
        db.add_all([
            PushToken(user_id=1, token="ExpoPushToken[private-android-token]", platform="android"),
            PushToken(user_id=1, token="ExpoPushToken[private-ios-token]", platform="ios"),
        ])
        db.commit()

    admin = api.headers["admin"]
    root = "/api/admin/push"
    created = api.client.post(f"{root}/manual", headers=admin, json={
        "title": "테스트", "body": "발송", "audience": "selected", "user_ids": [1, 2], "request_id": str(uuid4()),
    })
    assert created.status_code == 200, created.text
    dispatch_id = created.json()["data"]["id"]
    with api.session() as db:
        run_managed_pushes(db)
        db.execute(update(PushDelivery).where(PushDelivery.status == "sent").values(
            updated_at=utc_now() - timedelta(minutes=10),
        ))
        db.commit()
        push.sync_push_receipts(db, managed_only=True)

    detail = api.client.get(f"{root}/history/{dispatch_id}", headers=admin)
    assert detail.status_code == 200, detail.text
    row = detail.json()["data"]
    assert row["status"] == "partial"
    assert row["counts"]["partial"] == 1 and row["counts"]["skipped"] == 1
    by_user = {recipient["user_id"]: recipient for recipient in row["recipients"]}
    assert by_user[1]["status"] == "partial"
    assert {device["status"] for device in by_user[1]["deliveries"]} == {"delivered", "failed"}
    assert by_user[2]["reason"] == "no_device"
    assert "private-" not in detail.text
    matching = api.client.get(f"{root}/history?event_type=manual&status=partial", headers=admin)
    assert [entry["id"] for entry in matching.json()["data"]] == [dispatch_id]


def test_suggestion_reply_push_history_keeps_the_submitter_anonymous(api):
    with api.session() as db:
        dispatch = ManagedPushDispatch(
            event_type="suggestion_result", audience="author", title="AI·SW CAMPUS",
            body="건의사항에 답변이 등록되었어요", post_id=1, recipient_count=1,
        )
        db.add(dispatch)
        db.flush()
        dispatch_id = dispatch.id
        db.add(ManagedPushRecipient(dispatch_id=dispatch_id, user_id=1, status="delivered"))
        db.commit()

    detail = api.client.get(f"/api/admin/push/history/{dispatch_id}", headers=api.headers["admin"])
    assert detail.status_code == 200, detail.text
    result = detail.json()["data"]
    assert result["post_id"] == 1 and result["counts"]["delivered"] == 1
    recipient = result["recipients"][0]
    assert recipient["status"] == "delivered"
    assert all(recipient[field] is None for field in ("user_id", "nickname", "username"))


def test_push_history_filters_fcm_acceptance_separately_from_receipt_delivery(api):
    with api.session() as db:
        dispatch = ManagedPushDispatch(
            event_type="manual", audience="selected", title="Android pilot", body="Test",
            status="complete", recipient_count=2, created_by=3,
        )
        db.add(dispatch)
        db.flush()
        fcm_recipient = ManagedPushRecipient(dispatch_id=dispatch.id, user_id=1, status="accepted")
        expo_recipient = ManagedPushRecipient(dispatch_id=dispatch.id, user_id=2, status="delivered")
        db.add_all([fcm_recipient, expo_recipient])
        db.flush()
        db.add_all([
            PushDelivery(
                managed_push_recipient_id=fcm_recipient.id, platform="android", provider="fcm",
                status="accepted", token_snapshot="",
            ),
            PushDelivery(
                managed_push_recipient_id=expo_recipient.id, platform="ios", provider="expo",
                status="delivered", token_snapshot="", receipt_checked_at=utc_now(),
            ),
        ])
        dispatch_id = dispatch.id
        db.commit()

    root = "/api/admin/push/history"
    admin = api.headers["admin"]
    history = api.client.get(root, headers=admin, params={"status": "accepted"})
    assert history.status_code == 200
    assert [row["id"] for row in history.json()["data"]] == [dispatch_id]
    detail = api.client.get(f"{root}/{dispatch_id}", headers=admin)
    assert detail.status_code == 200
    data = detail.json()["data"]
    assert data["status"] == "accepted"
    assert data["counts"]["accepted"] == data["counts"]["delivered"] == 1
    assert data["recipients"][0]["status"] == "accepted"
    assert data["recipients"][0]["deliveries"] == [
        {"platform": "android", "provider": "fcm", "status": "accepted", "error_code": None, "checked_at": None},
    ]
