from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

import pytest
from sqlalchemy import select

from app.models.audit import OperationalAuditLog
from app.models.banner import Banner
from app.security import utc_now


BANNERS = "/api/banners"
REORDER = f"{BANNERS}/reorder"


def create_banner(api, title, **fields):
    response = api.client.post(
        BANNERS, headers=api.headers["admin"],
        json={"title": title, "image_url": f"/media/{title}.jpg", **fields},
    )
    assert response.status_code == 200
    return response.json()["data"]


def order(api, desired, expected):
    return api.client.put(
        REORDER, headers=api.headers["admin"],
        json={"banner_ids": desired, "expected_banner_ids": expected},
    )


def admin_banners(api):
    response = api.client.get(BANNERS, params={"include_inactive": True}, headers=api.headers["admin"])
    assert response.status_code == 200
    return response.json()["data"]


def test_reorder_returns_complete_banners_and_preserves_member_visibility(api):
    now = utc_now()
    first = create_banner(api, "first", sort_order=10, subtitle="keep subtitle", theme="purple", cta_href="/boards/2")
    hidden = create_banner(api, "hidden", sort_order=15, is_active=False)
    last = create_banner(api, "last", sort_order=20, image_urls={"desktop": "/media/desktop.jpg"}, cta_label="Keep label")
    future = create_banner(api, "future", sort_order=25, starts_at=(now + timedelta(days=1)).isoformat())
    expired = create_banner(api, "expired", sort_order=30, ends_at=(now - timedelta(days=1)).isoformat())
    with api.session() as db:
        placeholder = Banner(title="legacy placeholder", sort_order=35, is_active=True)
        db.add(placeholder)
        db.flush()
        placeholder_id = placeholder.id
        db.commit()

    previous = admin_banners(api)
    previous_by_id = {item["id"]: item for item in previous}
    expected = [first["id"], hidden["id"], last["id"], future["id"], expired["id"], placeholder_id]
    desired = [future["id"], last["id"], hidden["id"], expired["id"], first["id"], placeholder_id]

    result = order(api, desired, expected)
    assert result.status_code == 200
    updated = result.json()["data"]
    assert [(item["id"], item["sort_order"]) for item in updated] == list(zip(desired, range(1, 7)))
    for item in updated:
        previous_item = previous_by_id[item["id"]]
        assert {key: value for key, value in item.items() if key not in {"sort_order", "updated_at"}} == {
            key: value for key, value in previous_item.items() if key not in {"sort_order", "updated_at"}
        }

    members = api.client.get(BANNERS, headers=api.headers["owner"])
    assert [item["id"] for item in members.json()["data"]] == [last["id"], first["id"]]
    assert admin_banners(api) == updated
    repeat = order(api, desired, expected)
    assert repeat.status_code == 200
    assert repeat.json()["data"] == updated
    with api.session() as db:
        audit, = db.scalars(select(OperationalAuditLog).where(
            OperationalAuditLog.action == "banner.reorder"
        )).all()
        assert audit.actor_id == 3
        assert audit.target_type == "banner"


def test_reorder_rejects_concurrent_order_and_incomplete_banner_sets(api):
    first = create_banner(api, "first", sort_order=3)["id"]
    second = create_banner(api, "second", sort_order=3)["id"]
    third = create_banner(api, "third", sort_order=9)["id"]
    initial = [first, second, third]
    desired = [second, first, third]
    assert order(api, desired, initial).status_code == 200

    for target, expected in (
        ([first, third, second], initial),
        ([second, first], desired),
        ([second, first, 999999], desired),
    ):
        response = order(api, target, expected)
        assert response.status_code == 409
        assert response.json()["code"] == "BANNER_ORDER_CONFLICT"

    added = create_banner(api, "new")["id"]
    response = order(api, desired, desired)
    assert response.status_code == 409
    assert response.json()["code"] == "BANNER_ORDER_CONFLICT"
    assert [item["id"] for item in admin_banners(api)] == [*desired, added]


def test_same_order_compacts_legacy_ranks_and_an_empty_order_is_a_no_op(api):
    assert order(api, [], []).json() == {"status": "success", "data": []}
    first = create_banner(api, "first", sort_order=-3)["id"]
    last = create_banner(api, "last", sort_order=10)["id"]
    original = [first, last]

    compacted = order(api, original, original)
    assert compacted.status_code == 200
    assert [item["sort_order"] for item in compacted.json()["data"]] == [1, 2]
    assert order(api, original, original).json() == compacted.json()
    with api.session() as db:
        audit_logs = db.scalars(select(OperationalAuditLog).where(
            OperationalAuditLog.action == "banner.reorder"
        )).all()
        assert len(audit_logs) == 1


def test_reorder_requires_an_admin_and_strict_unique_positive_id_lists(api):
    banner_id = create_banner(api, "first")["id"]
    payload = {"banner_ids": [banner_id], "expected_banner_ids": [banner_id]}
    assert api.client.put(REORDER, json=payload).status_code == 401
    assert api.client.put(REORDER, json=payload, headers=api.headers["owner"]).status_code == 403

    for key in payload:
        for invalid in ([banner_id, banner_id], [0], [-1], [True], [float(banner_id)], [str(banner_id)]):
            response = api.client.put(REORDER, json={**payload, key: invalid}, headers=api.headers["admin"])
            assert response.status_code == 422
            assert response.json()["code"] == "VALIDATION_ERROR"


def test_permanent_banner_delete_removes_hidden_banner_and_records_audit(api):
    first = create_banner(api, "first")["id"]
    removed = create_banner(api, "remove me")["id"]
    last = create_banner(api, "last")["id"]
    url = f"{BANNERS}/{removed}"
    admin = api.headers["admin"]
    permanent = {"permanent": True}

    assert api.client.delete(url, params=permanent).status_code == 401
    assert api.client.delete(url, params=permanent, headers=api.headers["owner"]).status_code == 403
    hidden = api.client.delete(url, headers=admin)
    assert hidden.json() == {"status": "success", "data": {"id": removed, "is_active": False}}
    assert [item["id"] for item in admin_banners(api)] == [first, removed, last]

    response = api.client.delete(url, params=permanent, headers=admin)

    assert response.json() == {"status": "success", "data": {"id": removed, "deleted": True}}
    assert [item["id"] for item in admin_banners(api)] == [first, last]
    assert api.client.delete(url, params=permanent, headers=admin).status_code == 404
    with api.session() as db:
        assert db.get(Banner, removed) is None
        audit, = db.scalars(select(OperationalAuditLog).where(OperationalAuditLog.action == "banner.delete"))
        assert (audit.actor_id, audit.target_type, audit.target_id) == (3, "banner", removed)


def test_banner_create_appends_while_existing_explicit_ranks_and_edits_remain_supported(api):
    legacy = create_banner(api, "legacy", sort_order=-10)
    assert legacy["sort_order"] == -10
    inserted = create_banner(api, "inserted", sort_order=25)
    assert inserted["sort_order"] == 25
    appended = create_banner(api, "appended")
    assert appended["sort_order"] == 26
    url = f'{BANNERS}/{appended["id"]}'
    saved = api.client.put(url, headers=api.headers["admin"], json={"title": "renamed"})
    assert saved.status_code == 200
    assert saved.json()["data"]["sort_order"] == 26
    assert saved.json()["data"]["title"] == "renamed"

    moved = api.client.put(url, headers=api.headers["admin"], json={"sort_order": 0})
    assert moved.status_code == 200
    assert moved.json()["data"]["sort_order"] == 0
    hidden = api.client.delete(url, headers=api.headers["admin"])
    assert hidden.status_code == 200
    assert [item["sort_order"] for item in admin_banners(api)] == [-10, 0, 25]


@pytest.mark.parametrize("legacy_ranks", [[2_147_483_647], [2_147_483_647, 9, 2_147_483_647]])
def test_append_at_postgresql_integer_maximum_compacts_without_changing_observed_order(api, legacy_ranks):
    for index, rank in enumerate(legacy_ranks):
        create_banner(api, f"legacy-{index}", sort_order=rank, is_active=index % 2 == 0)
    before = admin_banners(api)
    assert [item["sort_order"] for item in before] == sorted(legacy_ranks)

    created = create_banner(api, "next")
    assert created["sort_order"] == len(before) + 1
    after = admin_banners(api)
    assert [(item["id"], item["sort_order"]) for item in after] == list(zip(
        [*(item["id"] for item in before), created["id"]],
        range(1, len(after) + 1),
    ))
    assert [item["is_active"] for item in after[:-1]] == [item["is_active"] for item in before]
    with api.session() as db:
        audit = db.scalars(select(OperationalAuditLog).where(
            OperationalAuditLog.action.in_(("banner.create", "banner.reorder"))
        )).all()
        assert len(audit) == len(after)
        assert {entry.action for entry in audit} == {"banner.create"}


def test_omitted_rank_appends_at_one_with_only_negative_legacy_ranks(api):
    negative = create_banner(api, "legacy", sort_order=-8)
    created = create_banner(api, "new")
    assert created["sort_order"] == 1
    assert admin_banners(api) == [negative, created]


def test_concurrent_banner_creates_get_distinct_appended_ranks(api):
    with api.session() as db:
        if db.get_bind().dialect.name != "postgresql":
            pytest.skip("The banner advisory lock requires PostgreSQL.")
    create_banner(api, "original", sort_order=5)
    ready = Barrier(2, timeout=5)

    def submit(title):
        ready.wait()
        return create_banner(api, title)["sort_order"]

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(submit, ("one", "two"))) == [6, 7]
