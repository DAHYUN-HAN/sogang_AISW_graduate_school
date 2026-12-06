from io import BytesIO

import pytest
from openpyxl import load_workbook
from sqlalchemy import select

from app.models.poll_roster_link import PollRosterLink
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
        for user_id, name, major, email in (
            (1, "Owner", "데이터사이언스ㆍ인공지능", "a74001@sogang.ac.kr"),
            (2, "Other", "소프트웨어공학", "other@sogang.ac.kr"),
            (3, "Admin", "인공지능", "A74003@SoGanG.ac.kr"),
        ):
            user = db.get(User, user_id)
            user.nickname, user.cohort, user.major, user.email = name, "099" if user_id == 1 else "074", major, email
        owner_id = add_roster(db, "OWNER", "컴퓨터시스템", "A74001", "ALL")
        add_roster(db, "OTHER", "소프트웨어공학", "A74002", "ALL")
        admin_id = add_roster(db, "ADMIN", "인공지능", "A74003")
        db.commit()
    return post_id, question, other_question, owner_id, admin_id


def test_automatic_report_matches_full_school_email_number_regardless_of_major_or_cohort(api):
    post_id, question, _, _, _ = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    headers = api.headers["admin"]

    ordinary = api.client.get(path, headers=headers).json()["data"]
    assert ordinary["unmatched"]["total"] == 3
    assert "match_source" not in ordinary["unmatched"]["items"][0]
    response = api.client.get(path, headers=headers, params={"auto_match": True})
    assert response.status_code == 200, response.text
    assert "no-store" in response.headers["cache-control"]
    dues = response.json()["data"]
    assert {group: report["total"] for group, report in dues.items()} == {"paid": 1, "unpaid": 1, "unmatched": 1}
    assert dues["paid"]["items"][0]["nickname"] == "Owner"
    assert dues["paid"]["items"][0]["match_source"] == "automatic"
    assert dues["paid"]["items"][0]["roster_member_id"] is None
    assert dues["unpaid"]["items"][0]["payment_scope"] == "UNPAID"
    assert dues["unpaid"]["items"][0]["match_source"] == "automatic"
    assert dues["unmatched"]["items"][0]["nickname"] == "Other"
    assert dues["unmatched"]["items"][0]["match_source"] is None
    assert "a74001@sogang.ac.kr" not in response.text
    assert "A74001" not in response.text
    with api.session() as db:
        assert db.scalars(select(PollRosterLink)).all() == []


def test_response_summary_and_workbook_match_automatic_dues_filter(api):
    post_id, question, other_question, _, _ = setup_automatic_dues(api)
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
        {"option_id": no["id"], "paid": 0, "unpaid": 0, "unmatched": 1, "total": 1},
    ]
    empty_summary = api.client.get(f"{dues_path(post_id, other_question['id'])}/response-summary", headers=headers)
    assert empty_summary.json()["data"] == [
        {"option_id": option["id"], "paid": 0, "unpaid": 0, "unmatched": 0, "total": 0}
        for option in other_question["options"]
    ]
    selected = api.client.get(path, headers=headers, params={"auto_match": True, "option_id": no["id"]})
    assert selected.json()["data"]["unmatched"]["items"][0]["answers"] == ["NO"]
    assert selected.json()["data"]["paid"]["total"] == 0
    excel = api.client.get(f"{path}/export", headers=headers, params={"auto_match": True, "option_id": yes["id"]})
    assert excel.status_code == 200, excel.text
    workbook = load_workbook(BytesIO(excel.content))
    assert workbook.sheetnames == ["납부자", "미납자", "명부 확인 필요"]
    assert [row[0] for row in workbook["납부자"].iter_rows(min_row=7, values_only=True)] == ["Owner"]
    assert [row[0] for row in workbook["미납자"].iter_rows(min_row=7, values_only=True)] == ["Admin"]
    assert workbook["명부 확인 필요"].max_row == 6
    assert "A74001" not in str(list(workbook["납부자"].values))
    assert workbook["납부자"]["E7"].value == "전체 납부"


def test_automatic_report_prioritizes_confirmed_links_and_never_reuses_occupied_roster(api):
    post_id, question, _, _, admin_id = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    headers = api.headers["admin"]

    assert link(api, path, 1, admin_id).status_code == 200
    report = api.client.get(path, headers=headers, params={"auto_match": True}).json()["data"]
    assert report["paid"]["total"] == 0
    confirmed = report["unpaid"]["items"][0]
    assert confirmed["nickname"] == "Owner"
    assert confirmed["match_source"] == "confirmed"
    assert confirmed["roster_member_id"] == admin_id
    assert {item["nickname"] for item in report["unmatched"]["items"]} == {"Other", "Admin"}


@pytest.mark.parametrize(("email", "name"), [
    ("other@sogang.ac.kr", "Other"),
    ("a74002@sogang.ac.kr.example.com", "Other"),
    ("a74002@example.com", "Other"),
    ("prea74002@sogang.ac.kr", "Other"),
    ("a74002+alias@sogang.ac.kr", "Other"),
    ("a74017@sogang.ac.kr", "Other"),
    ("a74002@sogang.ac.kr", "Somebody else"),
])
def test_automatic_report_rejects_unverified_email_identifier_or_name(api, email, name):
    post_id, question, _, _, _ = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    with api.session() as db:
        user = db.get(User, 2)
        user.username, user.email, user.nickname = "A74002", email, name
        db.commit()
    response = api.client.get(path, headers=api.headers["admin"], params={"auto_match": True})
    assert response.status_code == 200, response.text
    assert [item["user_id"] for item in response.json()["data"]["unmatched"]["items"]] == [2]


def test_automatic_report_matches_unique_normalized_decimal_digits(api):
    post_id, question, _, _, _ = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    with api.session() as db:
        db.get(User, 2).email = "a７４００２@SOGANG.AC.KR"
        db.commit()
    response = api.client.get(path, headers=api.headers["admin"], params={"auto_match": True})
    assert response.status_code == 200, response.text
    assert {item["user_id"] for item in response.json()["data"]["paid"]["items"]} == {1, 2}


def test_automatic_report_rejects_duplicate_normalized_numbers_across_accounts_and_roster(api):
    post_id, question, _, _, _ = setup_automatic_dues(api)
    path = dues_path(post_id, question["id"])
    headers = api.headers["admin"]
    with api.session() as db:
        add_roster(db, "Another roster name", "인공지능", "A７４００１")
        db.add(User(username="duplicate", nickname="Another account name",
                    email="a７４００３@sogang.ac.kr", password_hash="unused", is_active=False))
        db.commit()
    report = api.client.get(path, headers=headers, params={"auto_match": True}).json()["data"]
    assert report["unmatched"]["total"] == 3
