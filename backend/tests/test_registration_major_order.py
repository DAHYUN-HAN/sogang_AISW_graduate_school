from app.models.audit import OperationalAuditLog
from app.models.registration import MajorOption, PrivacyPolicyVersion
from app.security import utc_now
from sqlalchemy import select

MAJORS_PATH = "/api/registration/admin/majors"


def create_major(api, name, **fields):
    response = api.client.post(MAJORS_PATH, json={"name": name, **fields}, headers=api.headers["admin"])
    assert response.status_code == 200
    return response.json()["data"]


def admin_order(api):
    response = api.client.get(MAJORS_PATH, headers=api.headers["admin"])
    assert response.status_code == 200
    return [(item["name"], item["sort_order"]) for item in response.json()["data"]]


def test_major_writes_keep_contiguous_ranks_and_append_to_legacy_order(api):
    with api.session() as db:
        db.add_all([MajorOption(name="A", sort_order=10), MajorOption(name="B", sort_order=10)])
        db.commit()

    appended = create_major(api, "C")
    assert appended["sort_order"] == 3
    inserted = create_major(api, "D", sort_order=2)
    assert inserted["sort_order"] == 2

    path = f"{MAJORS_PATH}/{appended['id']}"
    response = api.client.put(path, json={"name": "Edited", "is_active": True}, headers=api.headers["admin"])
    assert response.status_code == 200
    assert admin_order(api) == [("A", 1), ("D", 2), ("B", 3), ("Edited", 4)]

    response = api.client.put(
        path, json={"name": "Edited", "is_active": True, "sort_order": 1}, headers=api.headers["admin"]
    )
    assert response.status_code == 200
    assert admin_order(api) == [("Edited", 1), ("A", 2), ("D", 3), ("B", 4)]


def test_reorder_majors_preserves_visibility_and_audits_once(api):
    first = create_major(api, "First")
    hidden = create_major(api, "Hidden")
    last = create_major(api, "Last")
    with api.session() as db:
        db.get(MajorOption, hidden["id"]).is_active = False
        db.add(PrivacyPolicyVersion(version="v1", effective_at=utc_now(), is_active=True))
        db.commit()

    ids = [last["id"], hidden["id"], first["id"]]
    for _ in range(2):
        response = api.client.put(
            f"{MAJORS_PATH}/reorder",
            json={"major_ids": ids, "expected_major_ids": ids[::-1]},
            headers=api.headers["admin"],
        )
        assert response.status_code == 200
        assert response.json() == {"status": "success", "data": {"major_ids": ids}}

    assert admin_order(api) == [("Last", 1), ("Hidden", 2), ("First", 3)]
    options = api.client.get("/api/registration/options").json()["data"]["majors"]
    assert [item["id"] for item in options] == [last["id"], first["id"]]
    with api.session() as db:
        logs = db.scalars(select(OperationalAuditLog).where(OperationalAuditLog.action == "registration.major.reorder")).all()
        assert [log.details for log in logs] == [{
            "before": {str(first["id"]): 1, str(hidden["id"]): 2, str(last["id"]): 3},
            "after_ids": ids,
        }]


def test_reorder_requires_admin_and_a_current_complete_set_of_ids(api):
    first = create_major(api, "First")
    last = create_major(api, "Last")
    path = f"{MAJORS_PATH}/reorder"
    desired = [last["id"], first["id"]]
    payload = {"major_ids": desired, "expected_major_ids": desired[::-1]}

    assert api.client.put(path, json=payload).status_code == 401
    assert api.client.put(path, json=payload, headers=api.headers["owner"]).status_code == 403
    for ids, status, code in (
        (desired[:1], 409, "MAJOR_ORDER_CONFLICT"),
        ([first["id"], first["id"]], 422, "VALIDATION_ERROR"),
    ):
        response = api.client.put(path, json={**payload, "major_ids": ids}, headers=api.headers["admin"])
        assert response.status_code == status
        assert response.json()["code"] == code
    assert admin_order(api) == [("First", 1), ("Last", 2)]


def test_stale_reorder_cannot_overwrite_another_admins_change(api):
    first = create_major(api, "First")
    second = create_major(api, "Second")
    third = create_major(api, "Third")
    first_id, second_id, third_id = first["id"], second["id"], third["id"]
    path = f"{MAJORS_PATH}/reorder"
    previous = [first_id, second_id, third_id]
    saved = api.client.put(
        path,
        json={"major_ids": [second_id, first_id, third_id], "expected_major_ids": previous},
        headers=api.headers["admin"],
    )
    assert saved.status_code == 200

    stale = api.client.put(
        path,
        json={"major_ids": [first_id, third_id, second_id], "expected_major_ids": previous},
        headers=api.headers["admin"],
    )
    assert stale.status_code == 409
    assert stale.json()["code"] == "MAJOR_ORDER_CONFLICT"
    assert admin_order(api) == [("Second", 1), ("First", 2), ("Third", 3)]


def test_major_writes_reject_equivalent_middle_dot_spellings(api):
    existing = create_major(api, "데이터사이언스ㆍ인공지능")
    separate = create_major(api, "인공지능")

    duplicate = api.client.post(MAJORS_PATH, json={"name": "데이터사이언스 · 인공지능"}, headers=api.headers["admin"])
    assert duplicate.status_code == 409
    duplicate = api.client.put(
        f"{MAJORS_PATH}/{separate['id']}",
        json={"name": "데이터사이언스・인공지능", "is_active": True},
        headers=api.headers["admin"],
    )
    assert duplicate.status_code == 409

    edited = api.client.put(
        f"{MAJORS_PATH}/{existing['id']}",
        json={"name": "데이터사이언스 · 인공지능", "is_active": True},
        headers=api.headers["admin"],
    )
    assert edited.status_code == 200
    assert admin_order(api) == [("데이터사이언스 · 인공지능", 1), ("인공지능", 2)]


def test_existing_equivalent_custom_labels_can_still_change_visibility(api):
    with api.session() as db:
        first = MajorOption(name="Program·Systems", sort_order=1)
        db.add_all([first, MajorOption(name="ProgramㆍSystems", sort_order=2)])
        db.flush()
        major_id = first.id
        db.commit()

    response = api.client.put(
        f"{MAJORS_PATH}/{major_id}",
        json={"name": "Program·Systems", "is_active": False},
        headers=api.headers["admin"],
    )
    assert response.status_code == 200
    assert response.json()["data"]["is_active"] is False
