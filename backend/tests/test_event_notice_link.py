"""일정에 짝지은 공지로만 이동한다. 일정 전용 화면을 없애면서 생긴 규칙이다."""

from datetime import datetime, timedelta

import pytest

from app.models.banner import Banner
from app.models.board import Board
from app.models.event import Event
from app.models.notification import Notification
from app.models.post import Post


EVENT_PAYLOAD = {
    "title": "새 일정",
    "category": "academic",
    "start_at": "2026-12-02T09:00:00Z",
}


def _setup(api) -> dict[str, int]:
    with api.session() as db:
        board = Board(
            name="학사 공지",
            slug="academic-notices-link-test",
            category="notices",
            board_type="notice",
            read_permission="user",
            write_permission="admin",
        )
        private_board = Board(
            name="관리자 공지",
            slug="private-notices-link-test",
            category="notices",
            board_type="notice",
            read_permission="admin",
        )
        inactive_board = Board(
            name="숨김 공지 게시판",
            slug="inactive-notices-link-test",
            category="notices",
            board_type="notice",
            is_active=False,
        )
        obsolete_board = Board(
            name="웨비나/특강 공지",
            slug="webinar-notices",
            category="notices",
            board_type="notice",
            read_permission="user",
        )
        db.add_all([board, private_board, inactive_board, obsolete_board])
        db.flush()
        published = Post(board_id=board.id, author_id=3, title="등록 안내", content="c", status="published")
        hidden = Post(board_id=board.id, author_id=3, title="비공개 안내", content="c", status="hidden")
        removed = Post(
            board_id=board.id,
            author_id=3,
            title="지워진 안내",
            content="c",
            status="published",
            deleted_at=datetime.utcnow(),
        )
        private = Post(board_id=private_board.id, author_id=3, title="관리자 안내", content="c")
        inactive = Post(board_id=inactive_board.id, author_id=3, title="숨김 게시판 안내", content="c")
        obsolete = Post(board_id=obsolete_board.id, author_id=3, title="기존 웨비나 안내", content="c")
        db.add_all([published, hidden, removed, private, inactive, obsolete])
        db.flush()
        start = datetime.utcnow() + timedelta(days=1)
        linked = Event(title="연계 있음", category="academic", start_at=start, notice_post_id=published.id)
        plain = Event(title="연계 없음", category="academic", start_at=start)
        to_hidden = Event(title="비공개 연계", category="event", start_at=start, notice_post_id=hidden.id)
        to_removed = Event(title="삭제 연계", category="other", start_at=start, notice_post_id=removed.id)
        to_private = Event(title="관리자 공지 연계", category="other", start_at=start, notice_post_id=private.id)
        to_legacy = Event(title="기존 일반 글 연계", category="other", start_at=start, notice_post_id=3)
        to_obsolete = Event(title="기존 웨비나 공지 연계", category="other", start_at=start, notice_post_id=obsolete.id)
        db.add_all([linked, plain, to_hidden, to_removed, to_private, to_legacy, to_obsolete])
        db.commit()
        return {
            "published": published.id,
            "hidden": hidden.id,
            "removed": removed.id,
            "private": private.id,
            "inactive": inactive.id,
            "obsolete": obsolete.id,
            "non_notice": 3,
            "missing": 123456,
            "linked": linked.id,
            "plain": plain.id,
            "to_hidden": to_hidden.id,
            "to_removed": to_removed.id,
            "to_private": to_private.id,
            "to_legacy": to_legacy.id,
            "to_obsolete": to_obsolete.id,
        }


def _events_by_id(api) -> dict[int, dict]:
    response = api.client.get("/api/events", headers=api.headers["owner"])
    assert response.status_code == 200
    return {item["id"]: item for item in response.json()["data"]}


def test_event_list_exposes_only_openable_notice_links(api) -> None:
    ids = _setup(api)
    events = _events_by_id(api)

    assert events[ids["linked"]]["notice_post_id"] == ids["published"]
    assert events[ids["plain"]]["notice_post_id"] is None
    # 눌러도 열리지 않을 공지는 연계가 없는 것처럼 내려준다. 화살표만 남으면 안 된다.
    assert events[ids["to_hidden"]]["notice_post_id"] is None
    assert events[ids["to_removed"]]["notice_post_id"] is None
    assert events[ids["to_private"]]["notice_post_id"] is None
    assert events[ids["to_legacy"]]["notice_post_id"] == ids["non_notice"]
    assert events[ids["to_obsolete"]]["notice_post_id"] == ids["obsolete"]


@pytest.mark.parametrize(
    "event_key,post_key",
    [("linked", "published"), ("to_legacy", "non_notice"), ("to_hidden", "hidden"), ("to_obsolete", "obsolete")],
)
def test_event_update_preserves_a_notice_link_when_omitted(api, event_key, post_key) -> None:
    ids = _setup(api)
    updated = api.client.put(f"/api/events/{ids[event_key]}", headers=api.headers["admin"], json=EVENT_PAYLOAD)
    assert updated.status_code == 200
    assert updated.json()["data"]["configured_notice_post_id"] == ids[post_key]

    with api.session() as db:
        assert db.get(Event, ids[event_key]).notice_post_id == ids[post_key]


def test_event_create_persists_a_client_supplied_notice_link(api) -> None:
    ids = _setup(api)
    created = api.client.post(
        "/api/events", headers=api.headers["admin"], json={**EVENT_PAYLOAD, "notice_post_id": ids["published"]}
    )
    assert created.status_code == 200
    event_id = created.json()["data"]["id"]
    assert _events_by_id(api)[event_id]["notice_post_id"] == ids["published"]


def test_event_api_omits_retired_fields_and_keeps_notice_link(api) -> None:
    ids = _setup(api)
    admin = api.headers["admin"]
    member = api.headers["owner"]
    retired_fields = {"location": "예전 장소", "description": "예전 설명"}
    created = api.client.post(
        "/api/events",
        headers=admin,
        json={**EVENT_PAYLOAD, **retired_fields, "notice_post_id": ids["published"]},
    )
    assert created.status_code == 200
    event_id = created.json()["data"]["id"]
    url = f"/api/events/{event_id}"

    updated = api.client.put(
        url, headers=admin, json={**EVENT_PAYLOAD, **retired_fields, "title": "일정 수정"}
    )
    detail = api.client.get(url, headers=member)
    for response in (created, updated, detail):
        assert response.status_code == 200
        event = response.json()["data"]
        assert retired_fields.keys().isdisjoint(event)
        assert event["notice_post_id"] == ids["published"]
    for response in (created, updated):
        assert response.json()["data"]["configured_notice_post_id"] == ids["published"]
    assert detail.json()["data"]["title"] == "일정 수정"
    listed = _events_by_id(api)[event_id]
    assert retired_fields.keys().isdisjoint(listed)
    assert listed["notice_post_id"] == ids["published"]

    schema = api.client.get("/openapi.json").json()["components"]["schemas"]
    for model in ("EventCreate", "EventUpdate"):
        assert retired_fields.keys().isdisjoint(schema[model]["properties"])
        assert "notice_post_id" in schema[model]["properties"]


def test_event_update_can_replace_then_remove_the_configured_link(api) -> None:
    ids = _setup(api)
    url = f"/api/events/{ids['to_hidden']}"
    admin = api.headers["admin"]

    replaced = api.client.put(url, headers=admin, json={**EVENT_PAYLOAD, "notice_post_id": ids["published"]})
    assert replaced.status_code == 200
    assert replaced.json()["data"]["notice_post_id"] == ids["published"]

    removed = api.client.put(url, headers=admin, json={**EVENT_PAYLOAD, "notice_post_id": None})
    assert removed.status_code == 200
    assert api.client.get(url, headers=admin).json()["data"]["configured_notice_post_id"] is None


@pytest.mark.parametrize("post_key", ["hidden", "removed", "private", "inactive", "non_notice", "obsolete", "missing"])
def test_event_mutations_reject_ineligible_new_targets(api, post_key) -> None:
    ids = _setup(api)
    payload = {**EVENT_PAYLOAD, "notice_post_id": ids[post_key]}
    admin = api.headers["admin"]
    created = api.client.post("/api/events", headers=admin, json=payload)
    updated = api.client.put(f"/api/events/{ids['linked']}", headers=admin, json=payload)

    for response in (created, updated):
        assert response.status_code == 422
        assert response.json()["code"] == "INVALID_EVENT_NOTICE"
    assert _events_by_id(api)[ids["linked"]]["notice_post_id"] == ids["published"]


def test_configured_link_for_private_post_is_visible_only_on_admin_detail(api) -> None:
    ids = _setup(api)
    url = f"/api/events/{ids['to_private']}"
    admin_detail = api.client.get(url, headers=api.headers["admin"])
    member_detail = api.client.get(url, headers=api.headers["owner"])

    assert admin_detail.status_code == member_detail.status_code == 200
    assert admin_detail.json()["data"]["configured_notice_post_id"] == ids["private"]
    assert admin_detail.json()["data"]["notice_post_id"] is None
    assert "configured_notice_post_id" not in member_detail.json()["data"]
    assert member_detail.json()["data"]["notice_post_id"] is None


@pytest.mark.parametrize("role,status,code", [(None, 401, "UNAUTHORIZED"), ("owner", 403, "FORBIDDEN")])
def test_event_link_writes_and_search_require_admin(api, role, status, code) -> None:
    ids = _setup(api)
    headers = api.headers[role] if role else {}
    payload = {**EVENT_PAYLOAD, "notice_post_id": ids["published"]}
    responses = (
        api.client.post("/api/events", headers=headers, json=payload),
        api.client.put(f"/api/events/{ids['plain']}", headers=headers, json=payload),
        api.client.get("/api/posts/admin/all", headers=headers, params={"event_notice_eligible": True}),
    )
    for response in responses:
        assert response.status_code == status
        assert response.json()["code"] == code


def test_admin_event_notice_search_filters_candidates_before_pagination(api) -> None:
    ids = _setup(api)
    response = api.client.get(
        "/api/posts/admin/all",
        headers=api.headers["admin"],
        params={"event_notice_eligible": True, "size": 1, "q": "안내"},
    )
    assert response.status_code == 200
    assert response.json()["pagination"]["total"] == 1
    assert [item["id"] for item in response.json()["data"]] == [ids["published"]]


def test_admin_post_id_filter_resolves_a_selected_notice(api) -> None:
    ids = _setup(api)
    response = api.client.get(
        "/api/posts/admin/all",
        headers=api.headers["admin"],
        params={"post_id": ids["obsolete"]},
    )
    assert response.status_code == 200
    assert [item["id"] for item in response.json()["data"]] == [ids["obsolete"]]


def test_banner_post_link_rejects_ineligible_targets_and_keeps_existing_links(api) -> None:
    ids = _setup(api)
    admin = api.headers["admin"]
    image = "/test/banner.jpg"
    with api.session() as db:
        legacy = Banner(image_url=image, cta_href=f"/board/post/{ids['obsolete']}")
        db.add(legacy)
        db.flush()
        legacy_id = legacy.id
        db.commit()
    legacy_url = f"/api/banners/{legacy_id}"
    banner = api.client.put(legacy_url, headers=admin, json={"cta_href": f"/board/post/{ids['obsolete']}", "is_active": False})
    assert banner.status_code == 200
    assert banner.json()["data"]["cta_href"] == f"/board/post/{ids['obsolete']}"

    for key in ("hidden", "private", "inactive", "non_notice", "obsolete", "missing"):
        href = f"/board/post/{ids[key]}"
        response = api.client.post("/api/banners", headers=admin, json={"image_url": image, "cta_href": href})
        assert response.status_code == 422
        assert response.json()["code"] == "INVALID_BANNER_NOTICE"

    created = api.client.post(
        "/api/banners", headers=admin, json={"image_url": image, "cta_href": f"/board/post/{ids['published']}"},
    )
    assert created.status_code == 200
    url = f"/api/banners/{created.json()['data']['id']}"
    assert api.client.put(url, headers=admin, json={"cta_href": f"/board/post/{ids['obsolete']}"}).status_code == 422
    external = api.client.put(url, headers=admin, json={"cta_href": "https://example.org/events"})
    assert external.status_code == 200
    assert external.json()["data"]["cta_href"] == "https://example.org/events"


def test_banner_direct_links_apply_the_same_notice_rule_on_the_app_domain(api, monkeypatch) -> None:
    from app.config import settings

    monkeypatch.setattr(settings, "public_api_url", "https://www.campus.example/api")
    post_id = _setup(api)["non_notice"]
    payload = {"image_url": "/test/banner.jpg"}
    for href in (
        f"/share/post/{post_id}",
        f"https://www.campus.example/board/post/{post_id}",
        f"https://campus.example/share/post/{post_id}",
    ):
        response = api.client.post("/api/banners", headers=api.headers["admin"], json={**payload, "cta_href": href})
        assert response.status_code == 422
        assert response.json()["code"] == "INVALID_BANNER_NOTICE"

    external = api.client.post("/api/banners", headers=api.headers["admin"], json={
        **payload, "cta_href": f"https://external.example/board/post/{post_id}",
    })
    assert external.status_code == 200


@pytest.mark.parametrize(
    "event_key,expected",
    [("linked", "published"), ("plain", None), ("to_hidden", None), ("to_private", None), ("to_legacy", "non_notice")],
)
def test_notifications_resolve_the_link_when_read(api, event_key, expected) -> None:
    """알림에 박아두지 않고 읽을 때 찾으므로, 발송 뒤에 연결해도 그 공지로 간다."""

    ids = _setup(api)
    with api.session() as db:
        db.add(Notification(
            user_id=1,
            notification_type="event",
            message="일정이 곧 시작해요",
            event_id=ids[event_key],
        ))
        db.commit()

    response = api.client.get("/api/notifications", headers=api.headers["owner"])
    assert response.status_code == 200
    row = next(item for item in response.json()["data"] if item["event_id"] == ids[event_key])
    assert row["event_notice_post_id"] == (ids[expected] if expected else None)


def test_a_link_added_after_the_notification_still_opens(api) -> None:
    ids = _setup(api)
    with api.session() as db:
        db.add(Notification(
            user_id=3,
            notification_type="event",
            message="일정이 곧 시작해요",
            event_id=ids["plain"],
        ))
        db.commit()

    before = api.client.get("/api/notifications", headers=api.headers["admin"]).json()["data"]
    assert next(i for i in before if i["event_id"] == ids["plain"])["event_notice_post_id"] is None

    response = api.client.put(
        f"/api/events/{ids['plain']}",
        headers=api.headers["admin"],
        json={**EVENT_PAYLOAD, "notice_post_id": ids["published"]},
    )
    assert response.status_code == 200

    after = api.client.get("/api/notifications", headers=api.headers["admin"]).json()["data"]
    assert next(i for i in after if i["event_id"] == ids["plain"])["event_notice_post_id"] == ids["published"]
