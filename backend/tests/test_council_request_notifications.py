from datetime import date

import pytest
from sqlalchemy import select

from app import push
from app.managed_push import run_managed_pushes
from app.models.board import Board
from app.models.managed_push import ManagedPushDispatch, ManagedPushRecipient
from app.models.notification import Notification, NotificationSetting, PushToken
from app.models.user import User
from app.notifications import create_notification
from app.routers import posts as posts_router


@pytest.mark.parametrize(
    ("board_type", "expected_message", "author"),
    [
        pytest.param("suggestion", "새 건의사항이 접수되었어요", "owner", id="member-suggestion"),
        pytest.param("mutual_aid", "새 상조회 신청이 접수되었어요", "admin", id="admin-mutual-aid"),
    ],
)
def test_new_council_request_notifies_only_other_opted_in_active_admins(
    api, password_hash, monkeypatch, board_type, expected_message, author
):
    monkeypatch.setattr(posts_router, "create_notification", create_notification)
    monkeypatch.setattr(posts_router, "_minimum_mutual_aid_event_date", lambda: date(2026, 12, 1))
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent_messages = []

    def record_expo_messages(_url, messages):
        sent_messages.extend(messages)
        return {"data": [{"status": "ok", "id": message["to"]} for message in messages]}

    monkeypatch.setattr(push, "_post_json", record_expo_messages)

    with api.session() as db:
        db.add_all(
            User(
                username=username,
                email=f"{username}@sogang.ac.kr",
                nickname=username,
                password_hash=password_hash,
                role="admin",
                is_active=username != "council_inactive",
            )
            for username in ("council_only", "council_default", "council_disabled", "council_inactive")
        )
        db.flush()
        user_ids = {user.username: user.id for user in db.scalars(select(User))}
        db.add_all(
            PushToken(user_id=user_id, token=f"ExpoPushToken[{user_id}]", platform="android")
            for user_id in user_ids.values()
        )
        db.add_all(
            [
                NotificationSetting(user_id=user_ids["council_only"], notify_notice=False, notify_council=True),
                NotificationSetting(user_id=user_ids["council_disabled"], notify_notice=True, notify_council=False),
            ]
        )
        if board_type == "suggestion":
            db.add(
                Board(
                    name="Suggestions",
                    slug="suggestions",
                    category="council",
                    board_type="suggestion",
                    read_permission="user",
                    write_permission="user",
                )
            )
            db.flush()
        board_id = db.scalar(select(Board.id).where(Board.board_type == board_type))
        db.commit()

    title = "Private submission title"
    content = "Private submission body"
    proof_url = "https://example.com/private-invite"
    payload = {"title": title, "content": content, "category": "general"}
    if board_type == "mutual_aid":
        payload.update(
            category="wedding",
            metadata={"event_date": "2026-12-02", "relation": "self", "proof_url": proof_url},
        )

    headers = api.headers[author]
    created = api.client.post(f"/api/boards/{board_id}/posts", json=payload, headers=headers)
    assert created.status_code == 200, created.text
    post_id = created.json()["data"]["id"]
    assert sent_messages == []

    expected_admins = {"council_only", "council_default"}
    if author == "owner":
        expected_admins.add("admin")
    expected_admin_ids = sorted(user_ids[username] for username in expected_admins)
    with api.session() as db:
        rows = db.scalars(select(Notification).order_by(Notification.user_id)).all()
        assert [(row.user_id, row.notification_type, row.post_id, row.message) for row in rows] == [
            (user_id, "council", post_id, expected_message) for user_id in expected_admin_ids
        ]
        assert db.scalar(
            select(NotificationSetting.id).where(NotificationSetting.user_id == user_ids["council_default"])
        ) is None
        dispatch = db.scalars(select(ManagedPushDispatch)).one()
        assert (dispatch.event_type, dispatch.post_id, dispatch.event_revision) == (f"{board_type}_intake", post_id, 0)
        recipients = db.scalars(select(ManagedPushRecipient).order_by(ManagedPushRecipient.user_id)).all()
        assert [(row.user_id, row.notification_id) for row in recipients if row.notification_id is not None] == [
            (notification.user_id, notification.id) for notification in rows
        ]

    edited = api.client.put(
        f"/api/posts/{post_id}",
        json={**payload, "content": "Edited submission"},
        headers=headers,
    )
    assert edited.status_code == 200, edited.text
    with api.session() as db:
        assert len(db.scalars(select(Notification)).all()) == len(expected_admin_ids)
        assert len(db.scalars(select(ManagedPushDispatch)).all()) == 1
        run_managed_pushes(db)
        opted_out = db.scalars(
            select(ManagedPushRecipient).where(ManagedPushRecipient.user_id == user_ids["council_disabled"])
        ).one()
        assert (opted_out.status, opted_out.reason, opted_out.notification_id) == ("skipped", "opted_out", None)

    assert sorted(message["to"] for message in sent_messages) == sorted(
        f"ExpoPushToken[{user_id}]" for user_id in expected_admin_ids
    )
    applicant = "Owner" if author == "owner" else "Admin"
    for message in sent_messages:
        assert message["body"] == expected_message
        assert message["data"]["post_id"] == post_id
        assert all(value not in str(message) for value in (applicant, title, content, proof_url))
    assert len(sent_messages) == len(expected_admin_ids)
