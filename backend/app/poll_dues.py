"""Administrator-only attendance report and confirmed roster linkage."""

from datetime import datetime, timedelta, timezone
from io import BytesIO

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.utils import get_column_letter
from sqlalchemy import and_, case, false, func, or_, select
from sqlalchemy.orm import Session

from app.audit import log_admin_action
from app.models.board import Board
from app.models.dues_payment import DuesPayment
from app.models.poll import PollBallot, PollOption, PollQuestion, PollSelection
from app.models.poll_roster_link import PollRosterLink
from app.models.student_roster import StudentRosterMember
from app.models.user import User
from app.polls import fail, readable_poll
from app.text_search import contains, search_pattern

GROUP_LABELS = {
    "paid": "납부자",
    "unpaid": "미납자",
    "unmatched": "명부 확인 필요",
}
SCOPE_LABELS = {
    "ALL": "전체 납부",
    "ONCE": "1회 납부",
    "UNPAID": "미납",
    None: "명부 확인 필요",
}


def report_question(db: Session, post_id: int, question_id: int, admin: User, *, lock: bool = False):
    post, _, poll = readable_poll(db, post_id, admin, lock=lock)
    question = db.scalar(
        select(PollQuestion).where(PollQuestion.id == question_id, PollQuestion.poll_id == poll.id)
    )
    if question is None:
        fail("NOT_FOUND", "이 공지의 투표를 찾을 수 없습니다.", 404)
    return post, question


def report_option(db: Session, question: PollQuestion, option_id: int | None) -> PollOption | None:
    if option_id is None:
        return None
    option = db.scalar(
        select(PollOption).where(PollOption.id == option_id, PollOption.question_id == question.id)
    )
    if option is None:
        fail("INVALID_POLL_OPTIONS", "이 투표의 항목을 선택해 주세요.")
    return option


def _question_responses(question_id: int):
    return (
        select(PollSelection.ballot_id, PollOption.id, PollOption.label, PollOption.sort_order)
        .join(PollOption, PollOption.id == PollSelection.option_id)
        .where(PollOption.question_id == question_id)
    )


def lock_voter_account(db: Session, user_id: int) -> None:
    # Votes and account deletion take the account lock before the post lock.
    # NO KEY UPDATE still serializes writes without blocking audit foreign keys.
    locked = db.scalar(select(User.id).where(User.id == user_id).with_for_update(key_share=True))
    if locked is None:
        fail("NOT_FOUND", "이 투표의 참여자를 찾을 수 없습니다.", 404)


def respondent(db: Session, question: PollQuestion, user_id: int) -> User:
    response_ids = _question_responses(question.id).with_only_columns(PollSelection.ballot_id)
    query = (
        select(User)
        .join(PollBallot, PollBallot.user_id == User.id)
        .where(User.id == user_id, PollBallot.poll_id == question.poll_id, PollBallot.id.in_(response_ids))
    )
    user = db.scalar(query)
    if user is None:
        fail("NOT_FOUND", "이 투표의 참여자를 찾을 수 없습니다.", 404)
    return user


def dues_report(
    db: Session,
    question: PollQuestion,
    option: PollOption | None,
    *,
    pages: dict[str, int] | None = None,
    size: int = 20,
) -> dict:
    responses = _question_responses(question.id).cte("question_responses")
    response_ids = select(responses.c.ballot_id)
    if option is not None:
        response_ids = response_ids.where(responses.c.id == option.id)

    voters = (
        select(
            PollBallot.id.label("ballot_id"),
            User.id.label("user_id"),
            User.nickname,
            User.cohort,
            User.major,
            PollRosterLink.roster_member_id,
            DuesPayment.scope,
            Board.name.label("once_board_name"),
            case(
                (PollRosterLink.user_id.is_(None), "unmatched"),
                (DuesPayment.id.is_(None), "unpaid"),
                else_="paid",
            ).label("group_key"),
        )
        .join(User, User.id == PollBallot.user_id)
        .outerjoin(PollRosterLink, PollRosterLink.user_id == User.id)
        .outerjoin(DuesPayment, DuesPayment.roster_member_id == PollRosterLink.roster_member_id)
        .outerjoin(Board, Board.id == DuesPayment.once_board_id)
        .where(PollBallot.poll_id == question.poll_id, PollBallot.id.in_(response_ids))
        .cte("voters")
    )
    ranked = select(
        voters,
        func.count().over(partition_by=voters.c.group_key).label("total"),
        func.row_number().over(
            partition_by=voters.c.group_key,
            order_by=(voters.c.cohort.nulls_last(), voters.c.nickname, voters.c.user_id),
        ).label("position"),
    ).cte("ranked_voters")
    query = (
        select(ranked, responses.c.label)
        .join(responses, responses.c.ballot_id == ranked.c.ballot_id)
        .order_by(ranked.c.group_key, ranked.c.position, responses.c.sort_order, responses.c.id)
    )
    bounds = {}
    if pages is not None:
        bounds = {group: ((page - 1) * size + 1, page * size) for group, page in pages.items()}
        # Retain the first row per group for totals, even when the requested page is empty.
        query = query.where(or_(ranked.c.position == 1, *(
            and_(ranked.c.group_key == group, ranked.c.position.between(first, last))
            for group, (first, last) in bounds.items()
        )))

    report = {group: {"items": [], "total": 0} for group in GROUP_LABELS}
    items_by_ballot = {}
    for row in db.execute(query):
        group = report[row.group_key]
        group["total"] = row.total
        if row.group_key in bounds and row.position < bounds[row.group_key][0]:
            continue
        if row.ballot_id not in items_by_ballot:
            scope = row.scope or ("UNPAID" if row.roster_member_id is not None else None)
            item = {
                "user_id": row.user_id,
                "nickname": row.nickname,
                "cohort": row.cohort,
                "major": row.major,
                "answers": [],
                "payment_scope": scope,
                "once_board_name": row.once_board_name,
                "roster_member_id": row.roster_member_id,
            }
            items_by_ballot[row.ballot_id] = item
            group["items"].append(item)
        items_by_ballot[row.ballot_id]["answers"].append(row.label)
    return report


def roster_candidates(db: Session, user: User, q: str | None) -> list[dict]:
    search = (q or "").strip()
    keyword = search_pattern(search or user.nickname)
    current_link = false()
    if not search:
        linked_id = select(PollRosterLink.roster_member_id).where(PollRosterLink.user_id == user.id).scalar_subquery()
        current_link = StudentRosterMember.id == linked_id
    matches = [current_link]
    if keyword is not None:
        matches.extend((
            contains(StudentRosterMember.name, keyword),
            contains(StudentRosterMember.student_number, keyword),
        ))
    rows = db.scalars(
        select(StudentRosterMember)
        .where(or_(*matches))
        .order_by(
            case((current_link, 0), else_=1),
            (func.lower(StudentRosterMember.student_number) == search.lower()).desc(),
            (StudentRosterMember.name == user.nickname).desc(),
            (func.lower(StudentRosterMember.major) == (user.major or "").strip().lower()).desc(),
            StudentRosterMember.name,
            StudentRosterMember.student_number,
        )
        .limit(20)
    )
    return [
        {"id": row.id, "name": row.name, "major": row.major, "student_number": row.student_number}
        for row in rows
    ]


def set_roster_link(
    db: Session,
    user_id: int,
    roster_member_id: int | None,
    *,
    expected_roster_member_id: int | None,
    admin_id: int,
    post_id: int,
    question_id: int,
) -> None:
    link = db.get(PollRosterLink, user_id)
    previous_id = link.roster_member_id if link is not None else None
    if previous_id == roster_member_id:
        return
    if previous_id != expected_roster_member_id:
        fail("POLL_ROSTER_LINK_CHANGED", "명부 연결이 변경되었습니다. 새로고침 후 다시 확인해 주세요.", 409)
    if roster_member_id is None:
        db.delete(link)
    else:
        # Serialize attempts to claim the same roster identity across different polls.
        member = db.scalar(
            select(StudentRosterMember).where(StudentRosterMember.id == roster_member_id)
            .with_for_update(key_share=True)
        )
        if member is None:
            fail("NOT_FOUND", "원우 명부 항목을 찾을 수 없습니다.", 404)
        owner_id = db.scalar(
            select(PollRosterLink.user_id).where(PollRosterLink.roster_member_id == roster_member_id)
        )
        if owner_id is not None and owner_id != user_id:
            fail("POLL_ROSTER_ALREADY_LINKED", "다른 계정에 이미 연결된 명부입니다.", 409)
        if link is None:
            db.add(PollRosterLink(user_id=user_id, roster_member_id=roster_member_id))
        else:
            link.roster_member_id = roster_member_id
    log_admin_action(
        db,
        actor_id=admin_id,
        action="poll.roster_link.update",
        target_type="user",
        target_id=user_id,
        details={
            "post_id": post_id,
            "question_id": question_id,
            "previous_roster_member_id": previous_id,
            "roster_member_id": roster_member_id,
        },
    )


def build_workbook(report: dict, *, title: str, question: str, option: str) -> bytes:
    workbook = Workbook(write_only=True)
    timestamp = datetime.now(timezone(timedelta(hours=9))).isoformat(sep=" ", timespec="seconds")
    header = ("이름", "기수", "전공", "응답", "납부 상태", "1회 납부 적용 게시판")
    for group, label in GROUP_LABELS.items():
        sheet = workbook.create_sheet(label)
        for column, width in enumerate((33, 18, 25, 28, 24, 32), start=1):
            sheet.column_dimensions[get_column_letter(column)].width = width
        sheet.freeze_panes = "A7"
        items = report[group]["items"]
        sheet.auto_filter.ref = f"A6:F{6 + len(items)}"
        _append_text_row(sheet, ("행사 공지", title))
        _append_text_row(sheet, ("투표", question))
        _append_text_row(sheet, ("선택한 응답", option))
        _append_text_row(sheet, ("내보낸 시각 (현재 등록된 회비 기준)", timestamp))
        sheet.append([])
        _append_text_row(sheet, header)
        for item in items:
            _append_text_row(sheet, (
                item["nickname"],
                item["cohort"],
                item["major"],
                ", ".join(item["answers"]),
                SCOPE_LABELS[item["payment_scope"]],
                item["once_board_name"],
            ))
    stream = BytesIO()
    workbook.save(stream)
    return stream.getvalue()


def _append_text_row(sheet, values) -> None:
    cells = []
    for value in values:
        if not isinstance(value, str):
            cells.append(value)
            continue
        cell = WriteOnlyCell(sheet, value=ILLEGAL_CHARACTERS_RE.sub("", value))
        cell.data_type = "s"
        cells.append(cell)
    sheet.append(cells)
