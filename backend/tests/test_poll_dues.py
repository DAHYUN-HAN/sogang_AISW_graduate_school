from io import BytesIO

from openpyxl import load_workbook
from sqlalchemy import select

from app.models.audit import OperationalAuditLog
from app.models.board import Board
from app.models.dues_payment import DuesPayment
from app.models.student_roster import StudentRosterMember
from app.models.user import User
from test_attendance_polls import choose, settings
from test_notice_polls import setup


def dues_path(post_id, question_id):
    return f"/api/posts/{post_id}/poll/questions/{question_id}/dues"


def link(api, path, user_id, roster_member_id, expected=None):
    return api.client.put(
        f"{path}/participants/{user_id}/roster-link",
        headers=api.headers["admin"],
        json={"roster_member_id": roster_member_id, "expected_roster_member_id": expected},
    )


def candidates(api, path, user_id, **query):
    return api.client.post(
        f"{path}/participants/{user_id}/roster-candidates",
        headers=api.headers["admin"],
        json=query,
    )


def test_dues_routes_require_admin_and_existing_question_respondent(api):
    _, post_id, poll = setup(api, settings())
    question, other_question = poll["questions"]
    assert choose(api, post_id, poll).status_code == 200
    path = dues_path(post_id, question["id"])
    requests = [
        ("GET", path, {}),
        ("GET", f"{path}/export", {}),
        ("POST", f"{path}/participants/1/roster-candidates", {"json": {}}),
        ("PUT", f"{path}/participants/1/roster-link", {
            "json": {"roster_member_id": None, "expected_roster_member_id": None},
        }),
    ]
    for method, endpoint, kwargs in requests:
        assert api.client.request(method, endpoint, **kwargs).status_code == 401
        assert api.client.request(method, endpoint, headers=api.headers["owner"], **kwargs).status_code == 403

    admin = api.headers["admin"]
    invalid_path = dues_path(post_id, 9999)
    assert api.client.get(invalid_path, headers=admin).status_code == 404
    assert api.client.get(path, headers=admin, params={"option_id": other_question["options"][0]["id"]}).status_code == 422
    wrong_question = dues_path(post_id, other_question["id"])
    assert candidates(api, wrong_question, 1).status_code == 404
    assert api.client.get(f"{path}/participants/1/roster-candidates", headers=admin).status_code == 405
    assert candidates(api, path, 1, q="a" * 101).status_code == 422
    assert link(api, wrong_question, 1, None).status_code == 404

    ordinary = api.client.get(
        f"/api/posts/{post_id}/poll/participants",
        headers=api.headers["owner"],
        params={"question_id": question["id"]},
    ).json()["data"]
    assert set(ordinary[0]) == {"user_id", "nickname", "cohort", "major", "answers"}


def test_report_uses_verified_roster_links_and_current_payments(api):
    _, post_id, poll = setup(api, settings())
    path = dues_path(post_id, poll["questions"][0]["id"])
    admin = api.headers["admin"]
    assert choose(api, post_id, poll).status_code == 200
    assert choose(api, post_id, poll, option=1, who="other").status_code == 200
    assert choose(api, post_id, poll, who="admin").status_code == 200
    assert choose(api, post_id, poll, index=1, who="owner").status_code == 200
    with api.session() as db:
        board = Board(name="활동 인증", slug="dues-activity", board_type="activity_certification", category="participation")
        owner = StudentRosterMember(name="Owner", major="AI", student_number="A75001")
        same_name = StudentRosterMember(name="Owner", major="SW", student_number="A75002")
        other = StudentRosterMember(name="Other", major="AI", student_number="A75003")
        db.add_all([board, owner, same_name, other])
        db.flush()
        db.add(DuesPayment(roster_member_id=owner.id, scope="ONCE", once_board_id=board.id))
        owner_id, same_name_id, other_id = owner.id, same_name.id, other.id
        db.commit()

    suggestions = candidates(api, path, 1)
    assert suggestions.status_code == 200, suggestions.text
    assert "no-store" in suggestions.headers["cache-control"]
    assert [row["student_number"] for row in suggestions.json()["data"]] == ["A75001", "A75002"]
    exact = candidates(api, path, 1, q="A75002")
    assert len(exact.json()["data"]) == 1
    fresh = api.client.get(path, headers=admin).json()["data"]
    assert {group: data["total"] for group, data in fresh.items()} == {"paid": 0, "unpaid": 0, "unmatched": 3}

    assert link(api, path, 1, owner_id).json()["data"] == {"roster_member_id": owner_id}
    assert link(api, path, 1, owner_id).status_code == 200
    stale_change = link(api, path, 1, same_name_id)
    assert stale_change.status_code == 409
    assert stale_change.json()["code"] == "POLL_ROSTER_LINK_CHANGED"
    stale_unlink = link(api, path, 1, None, expected=same_name_id)
    assert stale_unlink.status_code == 409
    assert stale_unlink.json()["code"] == "POLL_ROSTER_LINK_CHANGED"
    with api.session() as db:
        db.get(StudentRosterMember, owner_id).name = "Different"
        db.commit()
    linked = candidates(api, path, 1).json()["data"]
    assert [row["student_number"] for row in linked] == ["A75001", "A75002"]
    searched = candidates(api, path, 1, q="Owner").json()["data"]
    assert [row["student_number"] for row in searched] == ["A75002"]
    assert link(api, path, 2, owner_id).status_code == 409
    assert link(api, path, 2, other_id).status_code == 200
    report = api.client.get(path, headers=admin, params={"paid_page": 2, "size": 1})
    assert report.status_code == 200, report.text
    assert "no-store" in report.headers["cache-control"]
    assert report.json()["data"]["paid"] == {"items": [], "total": 1}
    report = api.client.get(path, headers=admin).json()["data"]
    assert report["paid"]["items"][0]["payment_scope"] == "ONCE"
    assert report["paid"]["items"][0]["once_board_name"] == "활동 인증"
    assert report["paid"]["items"][0]["answers"] == ["YES"]
    assert report["unpaid"]["items"][0]["payment_scope"] == "UNPAID"
    assert report["unmatched"]["items"][0]["payment_scope"] is None
    no_id = poll["questions"][0]["options"][1]["id"]
    filtered = api.client.get(path, headers=admin, params={"option_id": no_id}).json()["data"]
    assert {group: data["total"] for group, data in filtered.items()} == {"paid": 0, "unpaid": 1, "unmatched": 0}
    second = dues_path(post_id, poll["questions"][1]["id"])
    assert api.client.get(second, headers=admin).json()["data"]["paid"]["items"][0]["user_id"] == 1

    with api.session() as db:
        db.add(DuesPayment(roster_member_id=other_id, scope="ALL"))
        db.commit()
    assert {row["payment_scope"] for row in api.client.get(path, headers=admin).json()["data"]["paid"]["items"]} == {"ALL", "ONCE"}
    assert link(api, path, 1, None, expected=owner_id).status_code == 200
    assert link(api, path, 1, None, expected=owner_id).status_code == 200
    assert api.client.get(second, headers=admin).json()["data"]["unmatched"]["total"] == 1
    with api.session() as db:
        logs = db.scalars(select(OperationalAuditLog).where(OperationalAuditLog.action == "poll.roster_link.update")).all()
        assert len(logs) == 3


def test_xlsx_has_all_groups_filters_and_literal_values(api):
    _, post_id, poll = setup(api, settings(1))
    question = poll["questions"][0]
    path = dues_path(post_id, question["id"])
    assert choose(api, post_id, poll).status_code == 200
    assert choose(api, post_id, poll, option=1, who="other").status_code == 200
    with api.session() as db:
        db.get(User, 1).nickname = "=1+2\x08"
        member = StudentRosterMember(name="Owner", major="AI", student_number="A75001")
        board = Board(name="내보내지 않을 게시판", slug="poll-dues-export-once", category="participation", board_type="activity_certification")
        db.add_all([member, board])
        db.flush()
        db.add(DuesPayment(roster_member_id=member.id, scope="ONCE", once_board_id=board.id))
        roster_member_id = member.id
        db.commit()
    assert link(api, path, 1, roster_member_id).status_code == 200

    response = api.client.get(
        f"{path}/export", headers=api.headers["admin"], params={"option_id": question["options"][0]["id"]},
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-disposition"].endswith('.xlsx"')
    assert "no-store" in response.headers["cache-control"]
    workbook = load_workbook(BytesIO(response.content))
    assert workbook.sheetnames == ["납부자", "미납자", "명부 확인 필요"]
    assert workbook["납부자"].freeze_panes == "A7"
    assert workbook["납부자"].auto_filter.ref == "A6:E7"
    for sheet in workbook:
        assert sheet.max_column == 5
        assert tuple(cell.value for cell in sheet[6]) == ("이름", "기수", "전공", "응답", "납부 상태")
    paid = list(workbook["납부자"].values)
    assert any("YES" in row and "1회 납부" in row for row in paid)
    assert "내보내지 않을 게시판" not in str(paid)
    assert api.client.get(path, headers=api.headers["admin"]).json()["data"]["paid"]["items"][0]["once_board_name"] == "내보내지 않을 게시판"
    assert "A75001" not in str(paid)
    assert "Other" not in str(list(workbook["명부 확인 필요"].values))
    unsafe_name = next(cell for row in workbook["납부자"].iter_rows() for cell in row if cell.value == "=1+2")
    assert unsafe_name.data_type == "s"
