import os
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from sqlalchemy import select

from app import push
from app.managed_push import run_managed_pushes
from app.models.board import Board
from app.models.managed_push import ManagedPushDispatch, ManagedPushRecipient
from app.models.notification import Notification, PushToken
from app.models.post import Post
from app.models.post_extension import PostSuggestion
from app.models.user import User
from app.notifications import create_notification
from app.routers import posts as posts_router
from app.security import create_access_token


@pytest.mark.parametrize("workflow", ["suggestion", "mutual-aid"])
def test_council_workflow_rejects_stale_admin_revision(api, monkeypatch, workflow):
    monkeypatch.setattr(posts_router, "create_notification", create_notification)
    monkeypatch.setattr(push.settings, "expo_push_enabled", True)
    sent_messages = []

    def record_expo_messages(_url, messages):
        sent_messages.extend(messages)
        return {"data": [{"status": "ok", "id": f"test-ticket-{i}"} for i, _ in enumerate(messages)]}

    monkeypatch.setattr(push, "_post_json", record_expo_messages)
    with api.session() as db:
        db.add_all(
            PushToken(user_id=user_id, token=f"ExpoPushToken[{user_id}]", platform="android")
            for user_id in (1, 2, 3)
        )
        db.commit()

    post_id = 1
    field = "mutual_aid"
    expected_message = "상조회 신청이 승인되었어요"
    first = {"status": "completed"}
    stale = {"status": "rejected", "rejection_reason": "Private rejection"}
    if workflow == "suggestion":
        field = "suggestion"
        expected_message = "건의사항에 답변이 등록되었어요"
        first = {"status": "answered", "admin_reply": "First private reply"}
        stale = {"status": "answered", "admin_reply": "Stale private reply"}
        with api.session() as db:
            board = Board(
                name="Suggestions",
                slug="suggestions",
                category="council",
                board_type="suggestion",
                read_permission="user",
                write_permission="user",
            )
            db.add(board)
            db.flush()
            post = Post(board_id=board.id, author_id=1, title="Private title", content="Private body", is_anonymous=True)
            db.add(post)
            db.flush()
            db.add(PostSuggestion(post_id=post.id))
            post_id = post.id
            db.commit()

    headers = api.headers["admin"]
    path = f"/api/posts/{post_id}/{workflow}"
    updated = api.client.put(path, json={**first, "expected_revision": 0}, headers=headers)
    assert updated.status_code == 200, updated.text
    rejected = api.client.put(path, json={**stale, "expected_revision": 0}, headers=headers)
    assert rejected.status_code == 409, rejected.text
    assert rejected.json()["code"] == "CASE_CONFLICT"

    case = updated.json()["data"][field]
    assert case["revision"] == 1
    assert api.client.get(f"/api/posts/{post_id}", headers=headers).json()["data"][field] == case
    repeated = api.client.put(path, json={**first, "expected_revision": 1}, headers=headers)
    assert repeated.status_code == 200, repeated.text
    assert repeated.json()["data"][field] == case
    assert sent_messages == []
    with api.session() as db:
        notification = db.scalars(select(Notification)).one()
        assert (notification.user_id, notification.post_id, notification.message) == (1, post_id, expected_message)
        dispatch = db.scalars(select(ManagedPushDispatch)).one()
        assert (dispatch.event_type, dispatch.post_id, dispatch.event_revision) == (f"{field}_result", post_id, 1)
        recipient = db.scalars(select(ManagedPushRecipient)).one()
        assert (recipient.user_id, recipient.notification_id) == (1, notification.id)
        run_managed_pushes(db)

    message, = sent_messages
    assert message["to"] == "ExpoPushToken[1]"
    assert message["body"] == expected_message
    assert message["data"]["post_id"] == post_id
    assert "private" not in str(message).lower()


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="Requires PostgreSQL transaction locks")
@pytest.mark.parametrize("send_revision", [True, False], ids=["explicit-revision", "legacy-client"])
def test_two_admins_reviewing_the_same_revision_queue_one_result(api, monkeypatch, send_revision):
    with api.session() as db:
        db.get(User, 2).role = "admin"
        db.commit()

    ready = Barrier(2)
    lock_council_post = posts_router._lock_council_post

    def lock_after_both_requests_arrive(*args):
        ready.wait(timeout=10)
        return lock_council_post(*args)

    monkeypatch.setattr(posts_router, "_lock_council_post", lock_after_both_requests_arrive)
    requests = [
        (api.headers["admin"], {"status": "completed"}),
        ({"Authorization": f"Bearer {create_access_token(2, 'admin')}"}, {
            "status": "rejected", "rejection_reason": "Other administrator decision",
        }),
    ]

    def review(request):
        headers, payload = request
        if send_revision:
            payload = {**payload, "expected_revision": 0}
        return api.client.put("/api/posts/1/mutual-aid", json=payload, headers=headers)

    with ThreadPoolExecutor(max_workers=2) as executor:
        responses = list(executor.map(review, requests))

    assert sorted(response.status_code for response in responses) == [200, 409]
    assert next(response for response in responses if response.status_code == 409).json()["code"] == "CASE_CONFLICT"
    with api.session() as db:
        dispatch = db.scalars(select(ManagedPushDispatch)).one()
        assert (dispatch.post_id, dispatch.event_revision) == (1, 1)
