from io import BytesIO

import pytest
from openpyxl import load_workbook
from sqlalchemy import select

from app.models.poll_roster_link import PollRosterLink
from app.models.student_roster import StudentRosterMember
from app.models.user import User
from test_attendance_polls import choose, settings
from test_notice_polls import setup
from test_poll_dues import dues_path, link
from test_poll_dues_bulk import add_roster


def setup_automatic_dues(api):
    _, post_id, poll = setup(api, settings())
    question, other_question = poll["questions"]
    assert choose(api, post_id, poll).status_code == 200
    assert choose(api, post_id, poll, option=1, who="other").status_code == 200
    assert choose(api, post_id, poll, who="admin").status_code == 200
    with api.session() as db:
        for user_id, name, cohort, major, email in (
            (1, "Owner", "099", "데이터사이언스ㆍ인공지능", "a74001@sogang.ac.kr"),
            (2, "Other", "74 기", "데이터사이언스ㆍ인공지능", "other@sogang.ac.kr"),
            (3, "Admin", "074", "인공지능", "A74003@SoGanG.ac.kr"),
        ):
            user = db.get(User, user_id)
            user.nickname, user.cohort, user.major, user.email = name, cohort, major, email
        owner_id = add_roster(db, "OWNER", "컴퓨터시스템", "A74001", "ALL")
        add_roster(db, "OWNER", "데이터사이언스·인공지능", "A99001")
        add_roster(db, "OTHER", "데이터사이언스·인공지능", "A74002", "ALL")
        add_roster(db, "ADMIN", "인공지능", "A74003")
        db.commit()
    return post_id, question, other_question, owner_id


def test_automatic_report_matches_full_school_email_number_and_legacy_profiles(api):
    post_id, question, _, _ = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    headers = api.headers["admin"]

    saved_only = api.client.get(path, headers=headers, params={"auto_match": False}).json()["data"]
    assert saved_only["unmatched"]["total"] == 3
    assert "match_source" not in saved_only["unmatched"]["items"][0]
    response = api.client.get(path, headers=headers)
    assert response.status_code == 200, response.text
    assert "no-store" in response.headers["cache-control"]
    dues = response.json()["data"]
    assert {group: report["total"] for group, report in dues.items()} == {"paid": 2, "unpaid": 1, "unmatched": 0}
    assert {item["nickname"] for item in dues["paid"]["items"]} == {"Owner", "Other"}
    assert all(item["match_source"] == "automatic" for item in dues["paid"]["items"])
    assert all(item["roster_member_id"] is None for item in dues["paid"]["items"])
    assert dues["unpaid"]["items"][0]["payment_scope"] == "UNPAID"
    assert dues["unpaid"]["items"][0]["match_source"] == "automatic"
    assert "a74001@sogang.ac.kr" not in response.text
    assert "A74001" not in response.text
    with api.session() as db:
        assert db.scalars(select(PollRosterLink)).all() == []


def test_response_summary_and_workbook_match_automatic_dues_filter(api):
    post_id, question, other_question, _ = setup_automatic_dues(api)
    with api.session() as db:
        db.get(User, 3).email = "admin@sogang.ac.kr"
        db.commit()
    path = dues_path(post_id, question["id"])
    summary = f"{path}/response-summary"
    headers = api.headers["admin"]
    assert api.client.get(summary).status_code == 401
    assert api.client.get(summary, headers=api.headers["owner"]).status_code == 403
    assert api.client.get(f"{dues_path(post_id, 99999)}/response-summary", headers=headers).status_code == 404
    yes, no = question["options"]
    response = api.client.get(summary, headers=headers)
    assert response.status_code == 200, response.text
    assert "no-store" in response.headers["cache-control"]
    assert response.json()["data"] == [
        {"option_id": yes["id"], "paid": 1, "unpaid": 1, "unmatched": 0, "total": 2},
        {"option_id": no["id"], "paid": 1, "unpaid": 0, "unmatched": 0, "total": 1},
    ]
    empty_summary = api.client.get(f"{dues_path(post_id, other_question['id'])}/response-summary", headers=headers)
    assert empty_summary.json()["data"] == [
        {"option_id": option["id"], "paid": 0, "unpaid": 0, "unmatched": 0, "total": 0}
        for option in other_question["options"]
    ]
    selected = api.client.get(path, headers=headers, params={"auto_match": True, "option_id": no["id"]})
    assert selected.json()["data"]["paid"]["items"][0]["answers"] == ["NO"]
    assert selected.json()["data"]["paid"]["total"] == 1
    for option, paid_names, unpaid_names in ((yes, ["Owner"], ["Admin"]), (no, ["Other"], [])):
        excel = api.client.get(f"{path}/export", headers=headers, params={"option_id": option["id"]})
        assert excel.status_code == 200, excel.text
        workbook = load_workbook(BytesIO(excel.content))
        assert workbook.sheetnames == ["납부자", "미납자", "명부 확인 필요"]
        assert [row[0] for row in workbook["납부자"].iter_rows(min_row=7, values_only=True)] == paid_names
        assert [row[0] for row in workbook["미납자"].iter_rows(min_row=7, values_only=True)] == unpaid_names
        assert workbook["명부 확인 필요"].max_row == 6
        assert "A74001" not in str(list(workbook["납부자"].values))
        assert workbook["납부자"]["E7"].value == "전체 납부"

    saved_only_excel = api.client.get(f"{path}/export", headers=headers, params={"auto_match": False})
    assert saved_only_excel.status_code == 200, saved_only_excel.text
    saved_only_workbook = load_workbook(BytesIO(saved_only_excel.content))
    assert saved_only_workbook["납부자"].max_row == 6
    assert saved_only_workbook["명부 확인 필요"].max_row == 9


@pytest.mark.parametrize(("occupied_number", "confirmed_group", "unmatched_nickname"), [
    ("A74002", "paid", "Other"),
    ("A74003", "unpaid", "Admin"),
])
def test_automatic_report_prioritizes_confirmed_links_and_never_reuses_occupied_roster(
    api, occupied_number, confirmed_group, unmatched_nickname,
):
    post_id, question, _, _ = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    headers = api.headers["admin"]
    with api.session() as db:
        occupied_id = db.scalar(select(StudentRosterMember.id).where(StudentRosterMember.student_number == occupied_number))

    assert link(api, path, 1, occupied_id).status_code == 200
    report = api.client.get(path, headers=headers, params={"auto_match": True}).json()["data"]
    assert report["paid"]["total"] == 1
    assert report["unpaid"]["total"] == 1
    assert report["unmatched"]["total"] == 1
    confirmed = report[confirmed_group]["items"][0]
    assert confirmed["nickname"] == "Owner"
    assert confirmed["match_source"] == "confirmed"
    assert confirmed["roster_member_id"] == occupied_id
    assert report["unmatched"]["items"][0]["nickname"] == unmatched_nickname


@pytest.mark.parametrize(("email", "name", "cohort"), [
    ("other@sogang.ac.kr", "Other", "073"),
    ("a74002@sogang.ac.kr.example.com", "Other", "073"),
    ("a74002@example.com", "Other", "073"),
    ("prea74002@sogang.ac.kr", "Other", "073"),
    ("a74002+alias@sogang.ac.kr", "Other", "073"),
    ("a74017@sogang.ac.kr", "Other", "074"),
    ("a74002@sogang.ac.kr", "Somebody else", "074"),
])
def test_automatic_report_rejects_unverified_email_identifier_or_name(api, email, name, cohort):
    post_id, question, _, _ = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    with api.session() as db:
        user = db.get(User, 2)
        user.username, user.email, user.nickname, user.cohort = "A74002", email, name, cohort
        db.commit()
    response = api.client.get(path, headers=api.headers["admin"], params={"auto_match": True})
    assert response.status_code == 200, response.text
    assert [item["user_id"] for item in response.json()["data"]["unmatched"]["items"]] == [2]


def test_automatic_report_matches_unique_normalized_decimal_digits(api):
    post_id, question, _, _ = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    with api.session() as db:
        db.get(User, 2).email = "a７４００２@SOGANG.AC.KR"
        db.commit()
    response = api.client.get(path, headers=api.headers["admin"], params={"auto_match": True})
    assert response.status_code == 200, response.text
    assert {item["user_id"] for item in response.json()["data"]["paid"]["items"]} == {1, 2}


def test_automatic_report_rejects_duplicate_normalized_numbers_across_accounts_and_roster(api):
    post_id, question, _, _ = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    headers = api.headers["admin"]
    with api.session() as db:
        add_roster(db, "Another roster name", "인공지능", "A７４００１")
        db.add(User(username="duplicate", nickname="Another account name",
                    email="a７４００３@sogang.ac.kr", password_hash="unused", is_active=False))
        db.commit()
    report = api.client.get(path, headers=headers, params={"auto_match": True}).json()["data"]
    assert [item["user_id"] for item in report["paid"]["items"]] == [2]
    assert {item["user_id"] for item in report["unmatched"]["items"]} == {1, 3}


@pytest.mark.parametrize(("roster_row", "off_poll_account"), [
    pytest.param(("Other", "데이터사이언스ㆍ인공지능", "A74017"), None, id="duplicate-roster-profile"),
    pytest.param(("Someone else", "인공지능", "A７４００２"), None, id="duplicate-roster-number"),
    pytest.param(None, {
        "nickname": "Ot her", "cohort": "074", "major": "데이터사이언스·인공지능", "email": "duplicate@sogang.ac.kr",
    }, id="duplicate-account-profile"),
    pytest.param(None, {"nickname": "Someone else", "email": "a７４００２@sogang.ac.kr"}, id="claimed-school-number"),
])
def test_legacy_report_withholds_ambiguous_roster_candidates(api, roster_row, off_poll_account):
    post_id, question, _, _ = setup_automatic_dues(api)
    with api.session() as db:
        if roster_row:
            add_roster(db, *roster_row)
        if off_poll_account:
            db.add(User(username="off-poll", password_hash="unused", is_active=False, **off_poll_account))
        db.commit()

    response = api.client.get(
        dues_path(post_id, question["id"]), headers=api.headers["admin"], params={"auto_match": True},
    )
    assert response.status_code == 200, response.text
    assert [item["user_id"] for item in response.json()["data"]["unmatched"]["items"]] == [2]


def test_legacy_report_matches_are_excluded_from_bulk_confirmation(api):
    post_id, question, _, owner_id = setup_automatic_dues(api)
    path = f"{dues_path(post_id, question['id'])}/bulk-roster-candidates"
    headers = api.headers["admin"]

    preview = api.client.get(path, headers=headers)
    assert preview.status_code == 200, preview.text
    review = preview.json()["data"]
    assert [item["user_id"] for item in review["items"]] == [1]
    result = api.client.post(path, headers=headers, json={"snapshot": review["snapshot"]})
    assert result.status_code == 200, result.text
    assert result.json()["data"]["linked_count"] == 1
    with api.session() as db:
        saved_link = db.scalars(select(PollRosterLink)).one()
        assert (saved_link.user_id, saved_link.roster_member_id) == (1, owner_id)
