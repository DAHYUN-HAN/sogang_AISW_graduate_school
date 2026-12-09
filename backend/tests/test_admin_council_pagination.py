from datetime import date

import pytest
from app.models.board import Board
from app.models.post import Post
from app.models.post_extension import PostMutualAid, PostSuggestion
from app.security import utc_now

_PATH = "/api/posts/admin/all"


@pytest.mark.parametrize(
    ("board_type", "statuses"),
    (("mutual_aid", ("processing", "completed", "rejected")), ("suggestion", ("received", "answered"))),
)
def test_case_status_filters_before_total_and_pagination(api, board_type, statuses):
    newest_status, *rare_statuses = statuses
    with api.session() as db:
        board = Board(name="Council cases", slug=f"{board_type}-cases", category="council", board_type=board_type)
        db.add(board)
        db.flush()
        board_id = board.id
        status_by_post = [status for status in rare_statuses for _ in range(2)] + [newest_status] * 101
        created_at = utc_now()
        posts = [
            Post(board_id=board_id, author_id=1, title=f"Case {number}", content="Body", created_at=created_at)
            for number in range(len(status_by_post) + 1)
        ]
        db.add_all(posts)
        db.flush()
        expected = {status: [] for status in statuses}
        for post, status in zip(posts[:-1], status_by_post, strict=True):
            expected[status].insert(0, post.id)
            if board_type == "mutual_aid":
                db.add(PostMutualAid(
                    post_id=post.id, status=status, event_type="event", event_date=date(2026, 1, 1), relation="relative",
                ))
            else:
                db.add(PostSuggestion(post_id=post.id, status=status))
        if board_type == "suggestion":
            legacy_suggestion_id = posts[-1].id
            expected["received"].insert(0, legacy_suggestion_id)
        db.commit()

    headers = api.headers["admin"]
    for status in statuses:
        params = {"board_id": board_id, "board_type": board_type, "case_status": status, "size": 1, "page": 2}
        response = api.client.get(_PATH, params=params, headers=headers)
        assert response.status_code == 200
        result = response.json()
        assert result["pagination"] == {"page": 2, "size": 1, "total": len(expected[status]), "total_pages": len(expected[status])}
        assert [item["id"] for item in result["data"]] == expected[status][1:2]
        assert result["data"][0][board_type]["status"] == status

    late = api.client.get(_PATH, headers=headers, params={
        "board_id": board_id, "case_status": newest_status, "size": 1, "page": len(expected[newest_status]),
    })
    assert late.status_code == 200
    assert late.json()["pagination"]["total"] == len(expected[newest_status])
    assert [item["id"] for item in late.json()["data"]] == expected[newest_status][-1:]
    if board_type == "suggestion":
        pending = api.client.get(_PATH, headers=headers, params={"post_id": legacy_suggestion_id, "case_status": "received"})
        assert pending.status_code == 200
        assert [item["id"] for item in pending.json()["data"]] == [legacy_suggestion_id]


def test_council_activity_only_paginates_visible_notices_with_boolean_link(api):
    with api.session() as db:
        visible = Board(name="Notices", slug="council-test-notices", category="notices", board_type="notice")
        hidden = Board(
            name="Hidden notices", slug="council-test-hidden", category="notices", board_type="notice",
            metadata_json={"admin_hidden": True},
        )
        db.add_all([visible, hidden])
        db.flush()
        created_at = utc_now()
        linked = [
            Post(board_id=visible.id, author_id=1, title="Linked", content="Body", created_at=created_at,
                 metadata_json={"show_in_council_activity": True})
            for _ in range(3)
        ]
        db.add_all(linked)
        db.flush()
        expected = [post.id for post in reversed(linked)]
        db.add_all([
            Post(board_id=visible.id, author_id=1, title="Unlinked", content="Body", created_at=created_at)
            for _ in range(101)
        ])
        db.add_all([
            Post(board_id=board_id, author_id=1, title="Not a visible linked notice", content="Body",
                 created_at=created_at, metadata_json={"show_in_council_activity": flag})
            for board_id, flag in ((2, True), (hidden.id, True), (visible.id, "true"), (visible.id, 1), (visible.id, False))
        ])
        db.commit()

    response = api.client.get(_PATH, headers=api.headers["admin"], params={"council_activity": True, "size": 2, "page": 2})
    assert response.status_code == 200
    assert response.json()["pagination"] == {"page": 2, "size": 2, "total": 3, "total_pages": 2}
    assert [item["id"] for item in response.json()["data"]] == expected[2:]


def test_council_filters_require_admin_and_reject_incompatible_scopes(api):
    params = {"case_status": "received", "board_type": "suggestion"}
    assert api.client.get(_PATH, params=params).status_code == 401
    assert api.client.get(_PATH, params=params, headers=api.headers["owner"]).status_code == 403

    for params in (
        {"case_status": "all"},
        {"case_status": "received", "board_type": "mutual_aid"},
        {"case_status": "processing", "council_activity": True},
        {"council_activity": True, "board_type": "post"},
    ):
        response = api.client.get(_PATH, params=params, headers=api.headers["admin"])
        assert response.status_code == 422
        assert response.json()["code"] == "VALIDATION_ERROR"
