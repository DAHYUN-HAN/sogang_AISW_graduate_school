import pytest
from app.models.audit import OperationalAuditLog
from sqlalchemy import select


def create_faq(api, question, **fields):
    response = api.client.post(
        "/api/faqs",
        json={"question": question, "answer": "Answer", **fields},
        headers=api.headers["admin"],
    )
    assert response.status_code == 200
    return response.json()["data"]


def faq_list(api, *, include_inactive=False):
    response = api.client.get(
        "/api/faqs",
        params={"include_inactive": include_inactive},
        headers=api.headers["admin" if include_inactive else "owner"],
    )
    assert response.status_code == 200
    return response.json()["data"]


def test_category_free_faq_edit_preserves_existing_category_metadata(api):
    assert create_faq(api, "New question")["category"] is None
    legacy = create_faq(api, "Legacy question", category="general")
    response = api.client.put(
        f"/api/faqs/{legacy['id']}",
        json={"question": "Revised question", "answer": "Revised answer"},
        headers=api.headers["admin"],
    )
    assert response.status_code == 200
    assert response.json()["data"]["category"] == "general"


def test_reorder_faqs_persists_the_full_order_and_preserves_visibility(api):
    first = create_faq(api, "First", sort_order=3)
    hidden = create_faq(api, "Hidden", sort_order=3, is_active=False)
    last = create_faq(api, "Last", sort_order=8, category="general")
    ids = [last["id"], hidden["id"], first["id"]]
    expected = [first["id"], hidden["id"], last["id"]]

    for _ in range(2):
        response = api.client.put(
            "/api/faqs/reorder", json={"faq_ids": ids, "expected_faq_ids": expected}, headers=api.headers["admin"]
        )
        assert response.status_code == 200
        assert response.json() == {"status": "success", "data": {"faq_ids": ids}}

    items = faq_list(api, include_inactive=True)
    assert [(item["id"], item["sort_order"]) for item in items] == list(zip(ids, range(3)))
    assert items[0]["category"] == "general"
    assert [item["id"] for item in faq_list(api)] == [last["id"], first["id"]]
    with api.session() as db:
        logs = db.scalars(
            select(OperationalAuditLog).where(OperationalAuditLog.action == "faq.reorder")
        ).all()
        assert len(logs) == 1
        assert logs[0].details == {"faq_ids": ids}


def test_reorder_faqs_rejects_forbidden_and_invalid_requests_without_changing_order(api):
    first = create_faq(api, "First")
    second = create_faq(api, "Second")
    ids = [first["id"], second["id"]]

    unauthenticated = api.client.put("/api/faqs/reorder", json={"faq_ids": ids[::-1], "expected_faq_ids": ids})
    assert unauthenticated.status_code == 401
    unauthorized = api.client.put(
        "/api/faqs/reorder", json={"faq_ids": ids[::-1], "expected_faq_ids": ids}, headers=api.headers["owner"]
    )
    assert unauthorized.status_code == 403

    missing_snapshot = api.client.put(
        "/api/faqs/reorder", json={"faq_ids": ids[::-1]}, headers=api.headers["admin"]
    )
    assert missing_snapshot.status_code == 422

    for invalid_ids in ([ids[0], ids[0]], [ids[0], str(ids[1])]):
        invalid = api.client.put(
            "/api/faqs/reorder", json={"faq_ids": invalid_ids, "expected_faq_ids": ids}, headers=api.headers["admin"]
        )
        assert invalid.status_code == 422
        assert invalid.json()["code"] == "VALIDATION_ERROR"
        invalid_snapshot = api.client.put(
            "/api/faqs/reorder",
            json={"faq_ids": ids[::-1], "expected_faq_ids": invalid_ids},
            headers=api.headers["admin"],
        )
        assert invalid_snapshot.status_code == 422
        assert invalid_snapshot.json()["code"] == "VALIDATION_ERROR"

    for stale_ids in ([ids[0]], [ids[0], max(ids) + 1]):
        conflict = api.client.put(
            "/api/faqs/reorder", json={"faq_ids": stale_ids, "expected_faq_ids": ids}, headers=api.headers["admin"]
        )
        assert conflict.status_code == 409
        assert conflict.json()["code"] == "FAQ_ORDER_CONFLICT"

    assert [item["id"] for item in faq_list(api)] == ids


def test_reorder_rejects_an_old_snapshot_without_overwriting_a_newer_order(api):
    first, second, hidden = [
        create_faq(api, "First")["id"],
        create_faq(api, "Second")["id"],
        create_faq(api, "Hidden", is_active=False)["id"],
    ]
    expected = [first, second, hidden]
    newer = [second, first, hidden]
    stale = [first, hidden, second]
    assert api.client.put(
        "/api/faqs/reorder",
        json={"faq_ids": newer, "expected_faq_ids": expected},
        headers=api.headers["admin"],
    ).status_code == 200

    conflict = api.client.put(
        "/api/faqs/reorder",
        json={"faq_ids": stale, "expected_faq_ids": expected},
        headers=api.headers["admin"],
    )
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "FAQ_ORDER_CONFLICT"
    assert [item["id"] for item in faq_list(api, include_inactive=True)] == newer

    with api.session() as db:
        logs = db.scalars(
            select(OperationalAuditLog).where(OperationalAuditLog.action == "faq.reorder")
        ).all()
        assert len(logs) == 1


def test_only_admins_can_request_inactive_faqs(api):
    active = create_faq(api, "Active")
    hidden = create_faq(api, "Hidden", is_active=False)
    path = "/api/faqs?include_inactive=true"

    assert api.client.get(path).status_code == 401
    denied = api.client.get(path, headers=api.headers["owner"])
    assert denied.status_code == 403
    assert denied.json()["code"] == "FORBIDDEN"
    assert [item["id"] for item in faq_list(api)] == [active["id"]]
    assert [item["id"] for item in faq_list(api, include_inactive=True)] == [active["id"], hidden["id"]]


@pytest.mark.parametrize("first_order", [10, 2_147_483_647])
def test_faq_creation_appends_and_edit_preserves_order_unless_explicit(api, first_order):
    first = create_faq(api, "First", sort_order=first_order)
    second = create_faq(api, "Second")
    assert first["sort_order"] == first_order
    assert [item["id"] for item in faq_list(api)] == [first["id"], second["id"]]

    payload = {"question": "Edited", "answer": "New answer", "category": "account"}
    path = f"/api/faqs/{second['id']}"
    updated = api.client.put(path, json=payload, headers=api.headers["admin"])
    assert updated.status_code == 200
    item = updated.json()["data"]
    assert (item["question"], item["answer"], item["category"]) == ("Edited", "New answer", "account")
    assert item["sort_order"] == second["sort_order"]

    explicit = api.client.put(path, json={**payload, "sort_order": 0}, headers=api.headers["admin"])
    assert explicit.status_code == 200
    assert explicit.json()["data"]["sort_order"] == 0
    assert [item["id"] for item in faq_list(api)] == [second["id"], first["id"]]
