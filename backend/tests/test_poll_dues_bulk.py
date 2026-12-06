import pytest
from sqlalchemy import select

from app.models.audit import OperationalAuditLog
from app.models.board import Board
from app.models.dues_payment import DuesPayment
from app.models.poll_roster_link import PollRosterLink
from app.models.student_roster import StudentRosterMember
from app.models.user import User
from test_attendance_polls import choose, settings
from test_notice_polls import setup
from test_poll_dues import dues_path


def add_roster(db, name, major, student_number, scope=None, once_board_id=None):
    member = StudentRosterMember(name=name, major=major, student_number=student_number)
    db.add(member)
    db.flush()
    if scope is not None:
        db.add(DuesPayment(roster_member_id=member.id, scope=scope, once_board_id=once_board_id))
    return member.id


def setup_bulk_candidates(api):
    _, post_id, poll = setup(api, settings())
    question, other_question = poll["questions"]
    assert choose(api, post_id, poll).status_code == 200
    assert choose(api, post_id, poll, option=1, who="other").status_code == 200
    assert choose(api, post_id, poll, who="admin").status_code == 200
    with api.session() as db:
        for user_id, nickname in ((1, "Ow ner"), (2, "Other"), (3, "Admin")):
            user = db.get(User, user_id)
            user.nickname, user.cohort, user.major = nickname, "074", "AI 전공"
            user.email = f"a7400{user_id}@sogang.ac.kr"
        board = Board(name="한 번 참여", slug="bulk-once", board_type="activity_certification", category="participation")
        db.add(board)
        db.flush()
        owner_id = add_roster(db, "OWNER", "AI전공", "A74001", "ALL")
        other_id = add_roster(db, "Other", "ai전공", "A74002", "ONCE", board.id)
        add_roster(db, "Admin", "AI전공", "A74003")
        db.commit()
    path = f"{dues_path(post_id, question['id'])}/bulk-roster-candidates"
    return post_id, path, question, other_question, owner_id, other_id


def test_bulk_preview_is_admin_only_and_explicit_confirmation_links_only_current_paid_candidates(api):
    post_id, path, question, other_question, owner_id, other_id = setup_bulk_candidates(api)
    for method, payload in (("GET", {}), ("POST", {"json": {"snapshot": "0" * 64}})):
        assert api.client.request(method, path, **payload).status_code == 401
        assert api.client.request(method, path, headers=api.headers["owner"], **payload).status_code == 403

    admin = api.headers["admin"]
    unrelated_option = {"option_id": other_question["options"][0]["id"]}
    assert api.client.get(path, headers=admin, params=unrelated_option).status_code == 422
    selected_option = {"option_id": question["options"][0]["id"]}
    filtered = api.client.get(path, headers=admin, params=selected_option).json()["data"]
    assert [item["user_id"] for item in filtered["items"]] == [1]

    response = api.client.get(path, headers=admin)
    assert response.status_code == 200, response.text
    assert "no-store" in response.headers["cache-control"]
    reviewed = response.json()["data"]
    assert reviewed["items"] == [
        {"user_id": 2, "nickname": "Other", "cohort": "074", "major": "AI 전공", "student_number": "A74002",
         "payment_scope": "ONCE", "once_board_name": "한 번 참여"},
        {"user_id": 1, "nickname": "Ow ner", "cohort": "074", "major": "AI 전공", "student_number": "A74001",
         "payment_scope": "ALL", "once_board_name": None},
    ]
    with api.session() as db:
        assert db.scalars(select(PollRosterLink)).all() == []

    wrong_scope = api.client.post(path, headers=admin, params=selected_option, json={"snapshot": reviewed["snapshot"]})
    assert wrong_scope.status_code == 409
    result = api.client.post(path, headers=admin, json={"snapshot": reviewed["snapshot"]})
    assert result.status_code == 200, result.text
    assert "no-store" in result.headers["cache-control"]
    assert result.json()["data"] == {"linked_count": 2}
    with api.session() as db:
        links = db.scalars(select(PollRosterLink).order_by(PollRosterLink.user_id)).all()
        assert [(link.user_id, link.roster_member_id) for link in links] == [(1, owner_id), (2, other_id)]
        audits = db.scalars(select(OperationalAuditLog).where(OperationalAuditLog.action == "poll.roster_link.update")).all()
        assert {audit.target_id for audit in audits} == {1, 2}

    report = api.client.get(
        dues_path(post_id, question["id"]), headers=admin, params={"auto_match": False},
    ).json()["data"]
    assert report["paid"]["total"] == 2
    assert report["unpaid"]["total"] == 0
    assert report["unmatched"]["total"] == 1
    assert api.client.get(path, headers=admin).json()["data"]["items"] == []


def test_bulk_confirmation_rejects_stale_payment_for_entire_review(api):
    _, path, _, _, _, other_id = setup_bulk_candidates(api)
    admin = api.headers["admin"]
    reviewed = api.client.get(path, headers=admin).json()["data"]
    assert len(reviewed["items"]) == 2
    with api.session() as db:
        payment = db.scalar(select(DuesPayment).where(DuesPayment.roster_member_id == other_id))
        db.delete(payment)
        db.commit()

    response = api.client.post(path, headers=admin, json={"snapshot": reviewed["snapshot"]})
    assert response.status_code == 409, response.text
    assert response.json()["code"] == "POLL_BULK_CANDIDATES_CHANGED"
    with api.session() as db:
        assert db.scalars(select(PollRosterLink)).all() == []
    candidates = api.client.get(path, headers=admin).json()["data"]["items"]
    assert [item["user_id"] for item in candidates] == [1]


def test_bulk_matching_disqualifies_duplicates_even_if_unpaid_or_outside_poll(api):
    _, path, _, _, _, _ = setup_bulk_candidates(api)
    with api.session() as db:
        add_roster(db, "Another roster name", "ai 전공", "A７４００１")
        db.add(User(username="off-poll", nickname="Another account name",
                    email="a７４００２@sogang.ac.kr", password_hash="unused", is_active=False))
        db.commit()

    response = api.client.get(path, headers=api.headers["admin"])
    assert response.status_code == 200, response.text
    assert response.json()["data"]["items"] == []


def test_bulk_confirmation_rejects_concurrent_uncommitted_duplicate_account(api):
    with api.session() as db:
        if db.get_bind().dialect.name != "postgresql":
            pytest.skip("Requires PostgreSQL account-table locks")
    _, path, _, _, _, _ = setup_bulk_candidates(api)
    admin = api.headers["admin"]
    reviewed = api.client.get(path, headers=admin).json()["data"]
    assert len(reviewed["items"]) == 2

    with api.session() as pending:
        pending.add(User(username="future-duplicate", nickname="Owner", cohort="74", major="ai전공",
                         email="A74001@sogang.ac.kr", password_hash="unused"))
        pending.flush()
        result = api.client.post(path, headers=admin, json={"snapshot": reviewed["snapshot"]})
        assert result.status_code == 409, result.text
        assert result.json()["code"] == "POLL_BULK_CANDIDATES_CHANGED"
        pending.commit()

    with api.session() as db:
        assert db.scalars(select(PollRosterLink)).all() == []
    refreshed = api.client.get(path, headers=admin).json()["data"]
    assert [item["user_id"] for item in refreshed["items"]] == [2]
