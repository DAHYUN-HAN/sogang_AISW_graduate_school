"""Administrator-only attendance report and confirmed roster linkage."""

from collections import Counter
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from io import BytesIO
import json
import re

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.utils import get_column_letter
from sqlalchemy import Integer, and_, case, column, false, func, or_, select, text, values
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.audit import log_admin_action
from app.deps import require_admin
from app.dues_payer_import import STUDENT_NUMBER_PATTERN
from app.dues_payment_service import lock_dues_mutation
from app.models.board import Board
from app.models.dues_payment import DuesPayment
from app.models.poll import PollBallot, PollOption, PollQuestion, PollSelection
from app.models.poll_roster_link import PollRosterLink
from app.models.student_roster import StudentRosterMember
from app.models.user import User
from app.polls import fail, readable_poll
from app.security import SCHOOL_EMAIL_DOMAIN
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


def _dues_voters(
    db: Session,
    question: PollQuestion,
    responses,
    option: PollOption | None,
    *,
    auto_match: bool,
):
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
        )
        .join(User, User.id == PollBallot.user_id)
        .outerjoin(PollRosterLink, PollRosterLink.user_id == User.id)
    )
    effective_roster_id = PollRosterLink.roster_member_id
    if auto_match:
        pairs = [
            (account.id, member.id)
            for account, member in _unique_roster_matches(db, question, option, allow_legacy_match=True)
        ]
        if pairs:
            matched = values(
                column("user_id", Integer), column("roster_member_id", Integer)
            ).data(pairs).cte("automatic_roster_matches")
            member = StudentRosterMember.__table__.alias("automatic_roster_member")
            claim = PollRosterLink.__table__.alias("automatic_roster_claim")
            voters = (
                voters.outerjoin(matched, matched.c.user_id == User.id)
                .outerjoin(member, member.c.id == matched.c.roster_member_id)
                .outerjoin(claim, claim.c.roster_member_id == member.c.id)
            )
            # Recheck claims and existence in the payment query in case they changed during matching.
            effective_roster_id = func.coalesce(
                PollRosterLink.roster_member_id, case((claim.c.user_id.is_(None), member.c.id))
            )

    return (
        voters.add_columns(
            effective_roster_id.label("effective_roster_id"),
            DuesPayment.scope,
            Board.name.label("once_board_name"),
            case(
                (effective_roster_id.is_(None), "unmatched"),
                (DuesPayment.id.is_(None), "unpaid"),
                else_="paid",
            ).label("group_key"),
        )
        .outerjoin(DuesPayment, DuesPayment.roster_member_id == effective_roster_id)
        .outerjoin(Board, Board.id == DuesPayment.once_board_id)
        .where(PollBallot.poll_id == question.poll_id, PollBallot.id.in_(response_ids))
        .cte("voters")
    )


def dues_response_summary(db: Session, question: PollQuestion) -> list[dict]:
    responses = _question_responses(question.id).cte("question_responses")
    voters = _dues_voters(db, question, responses, None, auto_match=True)
    query = (
        select(
            PollOption.id.label("option_id"),
            *(
                func.count(func.distinct(voters.c.user_id)).filter(voters.c.group_key == group).label(group)
                for group in GROUP_LABELS
            ),
        )
        .outerjoin(responses, responses.c.id == PollOption.id)
        .outerjoin(voters, voters.c.ballot_id == responses.c.ballot_id)
        .where(PollOption.question_id == question.id)
        .group_by(PollOption.id, PollOption.sort_order)
        .order_by(PollOption.sort_order, PollOption.id)
    )
    report = []
    for row in db.execute(query).mappings():
        counts = dict(row)
        counts["total"] = sum(counts[group] for group in GROUP_LABELS)
        report.append(counts)
    return report


def dues_report(
    db: Session,
    question: PollQuestion,
    option: PollOption | None,
    *,
    pages: dict[str, int] | None = None,
    size: int = 20,
    auto_match: bool = False,
) -> dict:
    responses = _question_responses(question.id).cte("question_responses")
    voters = _dues_voters(db, question, responses, option, auto_match=auto_match)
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
            scope = row.scope or ("UNPAID" if row.effective_roster_id is not None else None)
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
            if auto_match:
                item["match_source"] = (
                    "confirmed" if row.roster_member_id is not None
                    else "automatic" if row.effective_roster_id is not None
                    else None
                )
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


@dataclass(frozen=True)
class BulkRosterCandidate:
    user_id: int
    nickname: str
    cohort: str | None
    major: str | None
    roster_member_id: int
    student_number: str
    payment_scope: str
    once_board_id: int | None
    once_board_name: str | None

    def display_item(self) -> dict:
        return {
            "user_id": self.user_id,
            "nickname": self.nickname,
            "cohort": self.cohort,
            "major": self.major,
            "student_number": self.student_number,
            "payment_scope": self.payment_scope,
            "once_board_name": self.once_board_name,
        }


def _normalized_roster_name(name: str) -> str:
    return "".join(name.lower().split())


def _normalized_student_number(value: str) -> str | None:
    value = value.upper()
    if not STUDENT_NUMBER_PATTERN.fullmatch(value):
        return None
    return "A" + "".join(str(int(digit)) for digit in value[1:])


def _student_number_from_school_email(email: str) -> str | None:
    local, _, domain = email.strip().rpartition("@")
    if domain.lower() != SCHOOL_EMAIL_DOMAIN:
        return None
    return _normalized_student_number(local)


def _legacy_identity_key(name: str, cohort: str | None, major: str | None) -> tuple[str, int, str] | None:
    name_key = _normalized_roster_name(name)
    cohort_key = (cohort or "").strip().removesuffix("기").rstrip()
    major_key = "".join((major or "").lower().split())
    if major_key == "데이터사이언스ㆍ인공지능":
        major_key = "데이터사이언스·인공지능"
    if name_key and major_key and re.fullmatch(r"\d{1,3}", cohort_key):
        return name_key, int(cohort_key), major_key
    return None


def _unique_roster_matches(
    db: Session, question: PollQuestion, option: PollOption | None, *, allow_legacy_match: bool = False,
):
    responses = _question_responses(question.id).with_only_columns(PollSelection.ballot_id)
    if option is not None:
        responses = responses.where(PollOption.id == option.id)
    respondent_ids = select(PollBallot.user_id).where(
        PollBallot.poll_id == question.poll_id, PollBallot.id.in_(responses),
    )
    accounts = select(
        User.id, User.nickname, User.cohort, User.major, User.email,
        User.id.in_(respondent_ids).label("voted"),
        PollRosterLink.user_id.is_not(None).label("linked"),
    ).outerjoin(PollRosterLink, PollRosterLink.user_id == User.id).order_by(User.cohort, User.nickname, User.id)
    account_number_counts = Counter()
    account_legacy_counts = Counter()
    unlinked_voters = []
    for account in db.execute(accounts):
        number = _student_number_from_school_email(account.email)
        legacy_key = (
            _legacy_identity_key(account.nickname, account.cohort, account.major) if allow_legacy_match else None
        )
        if number is not None:
            account_number_counts[number] += 1
        if legacy_key is not None:
            account_legacy_counts[legacy_key] += 1
        if account.voted and not account.linked and (number is not None or legacy_key is not None):
            unlinked_voters.append((account, number, legacy_key))
    if not unlinked_voters:
        return

    roster = select(
        StudentRosterMember.id, StudentRosterMember.name, StudentRosterMember.major, StudentRosterMember.student_number,
        DuesPayment.scope, DuesPayment.once_board_id, Board.name.label("once_board_name"),
        PollRosterLink.user_id.is_not(None).label("linked"),
    ).outerjoin(DuesPayment, DuesPayment.roster_member_id == StudentRosterMember.id).outerjoin(
        Board, Board.id == DuesPayment.once_board_id
    ).outerjoin(PollRosterLink, PollRosterLink.roster_member_id == StudentRosterMember.id)
    roster_by_number = {}
    roster_by_legacy_key = {}
    for row in db.execute(roster):
        number = _normalized_student_number(row.student_number)
        if number is None:
            continue
        # Different names and Unicode spellings still compete for the same full number.
        roster_by_number[number] = row if number not in roster_by_number else None
        if allow_legacy_match:
            legacy_key = _legacy_identity_key(row.name, number[1:3], row.major)
            if legacy_key is not None:
                roster_by_legacy_key[legacy_key] = number if legacy_key not in roster_by_legacy_key else None

    for account, number, legacy_key in unlinked_voters:
        if number is not None:
            row = roster_by_number.get(number)
            name = _normalized_roster_name(account.nickname)
            if (
                account_number_counts[number] == 1
                and row is not None
                and not row.linked
                and name
                and name == _normalized_roster_name(row.name)
            ):
                yield account, row
            continue

        # Reserve a roster number for any account that supplies it through school email.
        if legacy_key is None or account_legacy_counts[legacy_key] != 1:
            continue
        roster_number = roster_by_legacy_key.get(legacy_key)
        if roster_number is None or account_number_counts[roster_number] != 0:
            continue
        row = roster_by_number.get(roster_number)
        if row is not None and not row.linked:
            yield account, row


def _bulk_candidates(db: Session, question: PollQuestion, option: PollOption | None) -> list[BulkRosterCandidate]:
    return [
        BulkRosterCandidate(
            user_id=account.id,
            nickname=account.nickname,
            cohort=account.cohort,
            major=account.major,
            roster_member_id=row.id,
            student_number=row.student_number,
            payment_scope=row.scope,
            once_board_id=row.once_board_id,
            once_board_name=row.once_board_name,
        )
        for account, row in _unique_roster_matches(db, question, option)
        if row.scope in {"ALL", "ONCE"}
    ]


def _bulk_snapshot(question: PollQuestion, option: PollOption | None, candidates: list[BulkRosterCandidate]) -> str:
    reviewed = json.dumps(
        [question.id, option.id if option else None, [asdict(candidate) for candidate in candidates]],
        sort_keys=True, separators=(",", ":"),
    )
    return sha256(reviewed.encode()).hexdigest()


def bulk_roster_preview(db: Session, question: PollQuestion, option: PollOption | None) -> dict:
    candidates = _bulk_candidates(db, question, option)
    return {
        "items": [candidate.display_item() for candidate in candidates],
        "snapshot": _bulk_snapshot(question, option, candidates),
    }


def _bulk_candidates_changed():
    fail("POLL_BULK_CANDIDATES_CHANGED", "일괄 연결 후보가 변경되었습니다. 최신 후보를 다시 확인해 주세요.", 409)


def confirm_bulk_roster_links(
    db: Session, post_id: int, question_id: int, option_id: int | None, snapshot: str, admin: User,
) -> int:
    post, question = report_question(db, post_id, question_id, admin)
    option = report_option(db, question, option_id)
    initial = _bulk_candidates(db, question, option)
    if _bulk_snapshot(question, option, initial) != snapshot:
        _bulk_candidates_changed()
    if not initial:
        return 0

    try:
        postgres = db.get_bind().dialect.name == "postgresql"
        if postgres:
            db.execute(text("SET LOCAL lock_timeout = '500ms'"))

        # Take the dues advisory lock before anything an import's audit FK might need.
        lock_dues_mutation(db)
        # Follow the account-before-post order of individual confirmation and voting.
        user_ids = [candidate.user_id for candidate in initial]
        locked_users = db.scalars(select(User.id).where(User.id.in_(user_ids))
                                 .order_by(User.id).with_for_update(key_share=True)).all()
        if len(locked_users) != len(user_ids):
            _bulk_candidates_changed()
        db.expire(post)
        _, question = report_question(db, post_id, question_id, admin, lock=True)
        option = report_option(db, question, option_id)

        roster_ids = [candidate.roster_member_id for candidate in initial]
        locked_roster = db.scalars(select(StudentRosterMember.id).where(StudentRosterMember.id.in_(roster_ids))
                                  .order_by(StudentRosterMember.id).with_for_update(key_share=True)).all()
        if len(locked_roster) != len(roster_ids):
            _bulk_candidates_changed()

        if postgres:
            # A different account can become a duplicate by being inserted or edited.
            # Freeze identity writes only after taking the post and roster locks, as
            # those transactions may need Users FK access for their audit records.
            db.execute(text("LOCK TABLE users IN EXCLUSIVE MODE NOWAIT"))
        current_admin = db.get(User, admin.id, populate_existing=True)
        if current_admin is None or not current_admin.is_active:
            fail("UNAUTHORIZED", "Invalid access token.", 401)
        require_admin(current_admin)
        current = _bulk_candidates(db, question, option)
        if _bulk_snapshot(question, option, current) != snapshot:
            _bulk_candidates_changed()

        for candidate in current:
            set_roster_link(
                db, candidate.user_id, candidate.roster_member_id,
                expected_roster_member_id=None, admin_id=current_admin.id, post_id=post_id, question_id=question_id,
            )
        db.commit()
    except DBAPIError as error:
        if isinstance(error, IntegrityError) or getattr(error.orig, "sqlstate", None) in {"55P03", "40P01"}:
            db.rollback()
            _bulk_candidates_changed()
        raise
    return len(current)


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
