from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from sqlalchemy import select

from app.models.audit import OperationalAuditLog
from app.models.board import Board
from app.routers import boards as board_router

ARCHIVE_URL = "/api/boards/admin/council-introduction/archive"
CURRENT_SLUG = "gsa-executives"
PAST_SLUG = "gsa-past-councils"
ARCHIVE_REVISION = "council_archive_revision"


def make_boards(api, current, past):
    with api.session() as db:
        boards = [
            Board(
                slug=slug, name=slug, category="gsa", board_type="organization_intro",
                write_permission="admin", metadata_json=metadata, is_active=True,
            )
            for slug, metadata in ((CURRENT_SLUG, current), (PAST_SLUG, past))
        ]
        db.add_all(boards)
        db.flush()
        ids = tuple(board.id for board in boards)
        db.commit()
    return ids


def archive(api, expected, council_number=31):
    return api.client.post(
        ARCHIVE_URL, headers=api.headers["admin"],
        json={"council_number": council_number, "expected_current_metadata": expected},
    )


def stored_metadata(api, ids):
    with api.session() as db:
        return tuple(db.get(Board, board_id).metadata_json for board_id in ids)


def member_metadata(api, ids):
    responses = [api.client.get(f"/api/boards/{board_id}", headers=api.headers["owner"]) for board_id in ids]
    assert all(response.status_code == 200 for response in responses)
    return tuple(response.json()["data"]["metadata"] for response in responses)


def assert_conflict(response, code):
    assert response.status_code == 409
    assert response.json()["code"] == code


def test_archive_moves_stored_content_and_preserves_raw_fields_in_both_boards(api):
    member = {
        "name": " 이름 ", "role": "회장", "cohort": "72기", "image_url": "/api/media/11",
        "intro": " 상세 소개 ", "profile": {"extra": ["original"]},
    }
    entry = {
        "title": " 제31대 원우회 ", "greeting": " 인사말\n", "intro": "\n소개 원문 ",
        "list_summary": "회장 홍길동 외 5명",
        "body": " 별도 원문\n", "photo_urls": ["/api/media/2", "/api/media/1"],
        "attachment_urls": ["/api/media/5"], "banner_image_url": "/api/media/3",
        "members": [member], "president_name": "별도 원문", "extra": {"note": "그대로"},
    }
    current = {
        "council_introductions": [entry], "executives": [{"name": "legacy duplicate"}],
        "unrelated": {"keep": True},
    }
    old_entry = {"cohort": "제30대", "intro": "이전 소개", "activities": [{"id": 1}]}
    past = {"past_councils": [old_entry], "other": [1, 2]}
    ids = make_boards(api, current, past)

    result = archive(api, current)
    assert result.status_code == 200
    response = result.json()
    assert response["status"] == "success"
    saved_current = response["data"]["current_board"]
    saved_past = response["data"]["past_board"]
    assert (saved_current["id"], saved_past["id"]) == ids
    revision = saved_current["metadata"][ARCHIVE_REVISION]
    assert len(revision) == 32
    assert saved_current["metadata"] == {
        **current, "council_introductions": [], "executives": [], ARCHIVE_REVISION: revision,
    }
    assert saved_past["metadata"][ARCHIVE_REVISION] == revision
    assert saved_past["metadata"]["other"] == past["other"]
    previous, moved = saved_past["metadata"]["past_councils"]
    assert previous == old_entry
    assert {key: moved[key] for key in entry} == entry
    assert moved["cohort"] == "31"
    assert moved["president_cohort"] == "72기"
    assert moved["president_image_url"] == member["image_url"]
    assert stored_metadata(api, ids) == (saved_current["metadata"], saved_past["metadata"])
    assert member_metadata(api, ids) == (saved_current["metadata"], saved_past["metadata"])

    assert_conflict(archive(api, current), "COUNCIL_ARCHIVE_EXISTS")
    with api.session() as db:
        logs = db.scalars(select(OperationalAuditLog).where(
            OperationalAuditLog.action == "board.council.archive"
        )).all()
        assert len(logs) == 1
        assert logs[0].actor_id == 3


def test_archive_uses_legacy_executives_without_reformatting_the_member_objects(api):
    members = [
        {"name": "회장", "role": "원우회장", "unknown": {"public": False}},
        {"name": "부회장", "role": "부회장", "intro": " 원본 "},
    ]
    current = {"executives": members, "unrelated": "value"}
    ids = make_boards(api, current, None)
    response = archive(api, current)
    assert response.status_code == 200
    saved_current, saved_past = stored_metadata(api, ids)
    assert saved_current == {
        "council_introductions": [], "executives": [], "unrelated": "value",
        ARCHIVE_REVISION: saved_past[ARCHIVE_REVISION],
    }
    moved, = saved_past["past_councils"]
    assert moved["members"] == members
    assert moved["president_name"] == "회장"
    assert moved["vice_president_name"] == "부회장"
    assert member_metadata(api, ids) == (saved_current, saved_past)


def test_archive_keeps_unrecognized_member_fields_alongside_legacy_members(api):
    placeholder = {"extra": {"profile": "keep"}}
    member = {"name": "회장", "role": "회장", "image_url": "/api/media/29"}
    current = {
        "council_introductions": [{"title": "Current", "members": [placeholder]}],
        "executives": [member],
    }
    ids = make_boards(api, current, None)
    assert archive(api, current).status_code == 200
    _, past = stored_metadata(api, ids)
    archived, = past["past_councils"]
    assert archived["members"] == [placeholder, member]
    assert archived["president_image_url"] == member["image_url"]


@pytest.mark.parametrize("existing_number", ["31", "제031대", "31기", "제\u00a0031 대 원우회", "３１", 31])
def test_archive_rejects_duplicate_council_number_without_any_write(api, existing_number):
    current = {"council_introductions": [{"title": "Current", "intro": "example"}]}
    past = {"past_councils": [{"cohort": existing_number, "intro": "keep"}]}
    ids = make_boards(api, current, past)

    assert_conflict(archive(api, current), "COUNCIL_ARCHIVE_EXISTS")
    assert stored_metadata(api, ids) == (current, past)


@pytest.mark.parametrize("current", [None, {}, {"council_introductions": [], "executives": []}, {
    "council_introductions": [{"title": "현재 원우회", "intro": "  ", "members": []}],
}])
def test_archive_rejects_an_empty_current_introduction(api, current):
    past = {"past_councils": []}
    ids = make_boards(api, current, past)

    assert_conflict(archive(api, current), "COUNCIL_INTRO_EMPTY")
    assert stored_metadata(api, ids) == (current, past)


def test_archive_rejects_ambiguous_current_entries_without_clearing_anything(api):
    current = {"council_introductions": [{"title": "First", "intro": "one"}, {"title": "Second", "intro": "two"}]}
    ids = make_boards(api, current, None)
    assert_conflict(archive(api, current), "COUNCIL_INTRO_AMBIGUOUS")
    assert stored_metadata(api, ids) == (current, None)


def test_archive_allowing_exact_duplicate_current_entries_keeps_one_copy(api):
    entry = {"title": "Current", "intro": "example"}
    current = {"council_introductions": [entry, {}, entry]}
    make_boards(api, current, None)
    response = archive(api, current)
    assert response.status_code == 200
    archived, = response.json()["data"]["past_board"]["metadata"]["past_councils"]
    assert archived["intro"] == entry["intro"]


def test_archive_rejects_stale_source_and_stale_editors_for_either_board(api):
    current = {"council_introductions": [{"title": "Current", "intro": "latest"}]}
    past = {"past_councils": []}
    ids = make_boards(api, current, past)
    stale_current = {"council_introductions": [{"title": "Current", "intro": "stale"}]}
    assert_conflict(archive(api, stale_current), "BOARD_METADATA_CHANGED")
    assert stored_metadata(api, ids) == (current, past)

    assert archive(api, current).status_code == 200
    moved = stored_metadata(api, ids)
    for board_id, old_metadata in zip(ids, (current, past)):
        response = api.client.put(
            f"/api/boards/admin/{board_id}", headers=api.headers["admin"],
            json={"metadata": old_metadata, "expected_metadata": old_metadata, "name": "Stale"},
        )
        assert_conflict(response, "BOARD_METADATA_CHANGED")
    assert stored_metadata(api, ids) == moved

    saved = api.client.put(
        f"/api/boards/admin/{ids[0]}", headers=api.headers["admin"],
        json={"expected_metadata": moved[0], "metadata": {**moved[0], "fresh": True}},
    )
    assert saved.status_code == 200
    assert saved.json()["data"]["metadata"] == {**moved[0], "fresh": True}
    assert "expected_metadata" not in saved.json()["data"]


def test_archive_revision_rejects_old_full_metadata_saves_on_both_boards(api):
    current = {"council_introductions": [{"title": "Current", "intro": "latest"}]}
    past = {"past_councils": []}
    ids = make_boards(api, current, past)
    assert archive(api, current).status_code == 200

    updated = stored_metadata(api, ids)
    for board_id, obsolete, fresh in zip(ids, (current, past), updated):
        path = f"/api/boards/admin/{board_id}"
        stale = api.client.put(path, headers=api.headers["admin"], json={"metadata": obsolete})
        assert_conflict(stale, "BOARD_METADATA_CHANGED")
        fresh_legacy = api.client.put(
            path, headers=api.headers["admin"], json={"metadata": {**fresh, "fresh_legacy_save": True}},
        )
        assert fresh_legacy.status_code == 200
        assert fresh_legacy.json()["data"]["metadata"] == {**fresh, "fresh_legacy_save": True}

        settings_only = api.client.put(path, headers=api.headers["admin"], json={"description": "settings only"})
        assert settings_only.status_code == 200
        assert settings_only.json()["data"]["metadata"]["fresh_legacy_save"] is True


def test_archive_requires_admin_and_active_organization_boards(api):
    current = {"council_introductions": [{"title": "Valid"}]}
    ids = make_boards(api, current, None)
    payload = {"council_number": 31, "expected_current_metadata": current}
    assert api.client.post(ARCHIVE_URL, json=payload).status_code == 401
    assert api.client.post(ARCHIVE_URL, json=payload, headers=api.headers["owner"]).status_code == 403
    for number in (0, -1, "31", True, 1.5):
        response = api.client.post(ARCHIVE_URL, json={**payload, "council_number": number}, headers=api.headers["admin"])
        assert response.status_code == 422
    assert api.client.post(ARCHIVE_URL, json={"council_number": 31}, headers=api.headers["admin"]).status_code == 422

    with api.session() as db:
        db.get(Board, ids[0]).is_active = False
        db.commit()
    assert archive(api, current).status_code == 404

    with api.session() as db:
        db.get(Board, ids[0]).is_active = True
        db.get(Board, ids[1]).board_type = "post"
        db.commit()
    assert archive(api, current).status_code == 404
    assert stored_metadata(api, ids) == (current, None)


def test_board_editor_treats_json_booleans_as_distinct_from_numbers(api):
    original = {"flags": [True], "settings": {"limit": 1.0}}
    ids = make_boards(api, original, None)
    url = f"/api/boards/admin/{ids[0]}"
    mismatch = api.client.put(
        url, headers=api.headers["admin"],
        json={"expected_metadata": {"flags": [1], "settings": {"limit": 1}}, "metadata": None},
    )
    assert_conflict(mismatch, "BOARD_METADATA_CHANGED")
    matched = api.client.put(
        url, headers=api.headers["admin"],
        json={"expected_metadata": {"flags": [True], "settings": {"limit": 1}}, "metadata": None},
    )
    assert matched.status_code == 200
    assert stored_metadata(api, ids) == (None, None)


def test_concurrent_archives_cannot_move_the_same_introduction_twice(api):
    with api.session() as db:
        if db.get_bind().dialect.name != "postgresql":
            pytest.skip("The board advisory lock requires PostgreSQL.")
    current = {"council_introductions": [{"title": "Current", "intro": "example"}]}
    ids = make_boards(api, current, None)
    ready = Barrier(2, timeout=5)

    def submit(number):
        ready.wait()
        return archive(api, current, number)

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(submit, (31, 32)))
    assert sorted(result.status_code for result in results) == [200, 409]
    conflict = next(result for result in results if result.status_code == 409)
    assert_conflict(conflict, "BOARD_METADATA_CHANGED")
    cleared, past = stored_metadata(api, ids)
    assert cleared == {
        "council_introductions": [], "executives": [], ARCHIVE_REVISION: past[ARCHIVE_REVISION],
    }
    assert len(past["past_councils"]) == 1


def test_archive_rolls_back_both_board_writes_if_audit_write_fails(api, monkeypatch):
    current = {"council_introductions": [{"title": "Current", "intro": "example"}]}
    past = {"past_councils": [{"cohort": "30", "intro": "previous"}]}
    ids = make_boards(api, current, past)

    def fail_audit(db, **_kwargs):
        db.flush()
        raise RuntimeError("audit write failed")

    monkeypatch.setattr(board_router, "log_admin_action", fail_audit)
    with pytest.raises(RuntimeError, match="audit write failed"):
        archive(api, current)
    assert stored_metadata(api, ids) == (current, past)
