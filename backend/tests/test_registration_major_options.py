from sqlalchemy import select

from app.models.audit import OperationalAuditLog
from app.models.registration import MajorOption, PrivacyPolicyVersion
from app.security import utc_now


MAJORS_PATH = "/api/registration/admin/majors"


def test_reorder_majors_persists_contiguous_ranks_and_updates_signup_order(api) -> None:
    with api.session() as db:
        first = MajorOption(name="데이터사이언스", sort_order=10)
        hidden = MajorOption(name="소프트웨어", sort_order=20, is_active=False)
        last = MajorOption(name="인공지능", sort_order=20)
        db.add_all([first, hidden, last, PrivacyPolicyVersion(version="2026-12", effective_at=utc_now())])
        db.flush()
        previous = [first.id, hidden.id, last.id]
        ordered = [last.id, hidden.id, first.id]
        db.commit()

    url = f"{MAJORS_PATH}/order"
    assert api.client.put(url, headers=api.headers["owner"], json={"major_ids": ordered}).status_code == 403
    for invalid in (ordered[:-1], [ordered[0], ordered[0], ordered[1]], [ordered[0], ordered[1], 9999]):
        response = api.client.put(url, headers=api.headers["admin"], json={"major_ids": invalid})
        assert response.status_code == 409
        assert response.json()["code"] == "MAJOR_ORDER_CHANGED"
    before = api.client.get(MAJORS_PATH, headers=api.headers["admin"]).json()["data"]
    assert [(major["id"], major["sort_order"]) for major in before] == list(zip(previous, [10, 20, 20]))

    for _ in range(2):
        response = api.client.put(url, headers=api.headers["admin"], json={"major_ids": ordered})
        assert response.status_code == 200
        assert [(major["id"], major["sort_order"]) for major in response.json()["data"]] == list(zip(ordered, [1, 2, 3]))

    signup = api.client.get("/api/registration/options").json()["data"]["majors"]
    assert [major["id"] for major in signup] == [ordered[0], ordered[2]]
    with api.session() as db:
        audit_records = db.scalars(select(OperationalAuditLog).where(
            OperationalAuditLog.action == "registration.major.reorder",
        )).all()
        assert len(audit_records) == 1


def test_major_order_can_be_omitted_and_equivalent_title_cannot_be_recreated(api) -> None:
    headers = api.headers["admin"]
    first = api.client.post(MAJORS_PATH, headers=headers, json={
        "name": "데이터사이언스ㆍ인공지능", "sort_order": 10,
    })
    assert first.status_code == 200
    second = api.client.post(MAJORS_PATH, headers=headers, json={"name": "인공지능"})
    assert second.status_code == 200
    created = second.json()["data"]
    assert created["sort_order"] == 11

    duplicate = api.client.post(MAJORS_PATH, headers=headers, json={"name": "데이터사이언스 · 인공지능"})
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "CONFLICT"

    path = f"{MAJORS_PATH}/{created['id']}"
    update = api.client.put(path, headers=headers, json={"name": "인공지능 전공", "is_active": True})
    assert update.status_code == 200
    assert update.json()["data"]["sort_order"] == 11
    duplicate_update = api.client.put(path, headers=headers, json={"name": "데이터사이언스·인공지능", "is_active": True})
    assert duplicate_update.status_code == 409
    legacy_update = api.client.put(path, headers=headers, json={"name": "인공지능 전공", "sort_order": 2, "is_active": True})
    assert legacy_update.status_code == 200
    assert legacy_update.json()["data"]["sort_order"] == 2
