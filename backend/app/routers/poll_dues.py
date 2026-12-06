from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.deps import get_db, require_admin
from app.models.user import User
from app.poll_dues import (
    bulk_roster_preview,
    build_workbook,
    confirm_bulk_roster_links,
    dues_report,
    dues_response_summary,
    lock_voter_account,
    report_option,
    report_question,
    respondent,
    roster_candidates,
    set_roster_link,
)
from app.response import success_response
from app.schemas.poll import PollBulkRosterLinkWrite, PollRosterCandidateSearch, PollRosterLinkWrite

router = APIRouter(prefix="/posts/{post_id}/poll/questions/{question_id}/dues")

PRIVATE_CACHE_CONTROL = "private, no-store"
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("")
def list_dues(
    post_id: int,
    question_id: int,
    response: Response,
    option_id: int | None = Query(None, ge=1),
    auto_match: bool = False,
    paid_page: int = Query(1, ge=1, le=2_147_483_647),
    unpaid_page: int = Query(1, ge=1, le=2_147_483_647),
    unmatched_page: int = Query(1, ge=1, le=2_147_483_647),
    size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    _, question = report_question(db, post_id, question_id, admin)
    option = report_option(db, question, option_id)
    report = dues_report(
        db, question, option, pages={"paid": paid_page, "unpaid": unpaid_page, "unmatched": unmatched_page},
        size=size, auto_match=auto_match,
    )
    response.headers["Cache-Control"] = PRIVATE_CACHE_CONTROL
    return success_response(report)


@router.get("/response-summary")
def list_dues_response_summary(
    post_id: int,
    question_id: int,
    response: Response,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    _, question = report_question(db, post_id, question_id, admin)
    response.headers["Cache-Control"] = PRIVATE_CACHE_CONTROL
    return success_response(dues_response_summary(db, question))


@router.get("/bulk-roster-candidates")
def preview_bulk_roster_links(
    post_id: int,
    question_id: int,
    response: Response,
    option_id: int | None = Query(None, ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    _, question = report_question(db, post_id, question_id, admin)
    option = report_option(db, question, option_id)
    response.headers["Cache-Control"] = PRIVATE_CACHE_CONTROL
    return success_response(bulk_roster_preview(db, question, option))


@router.post("/bulk-roster-candidates")
def apply_bulk_roster_links(
    post_id: int,
    question_id: int,
    payload: PollBulkRosterLinkWrite,
    response: Response,
    option_id: int | None = Query(None, ge=1),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    linked_count = confirm_bulk_roster_links(db, post_id, question_id, option_id, payload.snapshot, admin)
    response.headers["Cache-Control"] = PRIVATE_CACHE_CONTROL
    return success_response({"linked_count": linked_count})


@router.post("/participants/{user_id}/roster-candidates")
def list_roster_candidates(
    post_id: int,
    question_id: int,
    user_id: int,
    payload: PollRosterCandidateSearch,
    response: Response,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    _, question = report_question(db, post_id, question_id, admin)
    user = respondent(db, question, user_id)
    response.headers["Cache-Control"] = PRIVATE_CACHE_CONTROL
    return success_response(roster_candidates(db, user, payload.q))


@router.put("/participants/{user_id}/roster-link")
def update_roster_link(
    post_id: int,
    question_id: int,
    user_id: int,
    payload: PollRosterLinkWrite,
    response: Response,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    lock_voter_account(db, user_id)
    _, question = report_question(db, post_id, question_id, admin, lock=True)
    respondent(db, question, user_id)
    set_roster_link(
        db, user_id, payload.roster_member_id,
        expected_roster_member_id=payload.expected_roster_member_id,
        admin_id=admin.id, post_id=post_id, question_id=question_id,
    )
    db.commit()
    response.headers["Cache-Control"] = PRIVATE_CACHE_CONTROL
    return success_response({"roster_member_id": payload.roster_member_id})


@router.get("/export")
def export_dues(
    post_id: int,
    question_id: int,
    option_id: int | None = Query(None, ge=1),
    auto_match: bool = False,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    post, question = report_question(db, post_id, question_id, admin)
    option = report_option(db, question, option_id)
    report = dues_report(db, question, option, auto_match=auto_match)
    content = build_workbook(report, title=post.title, question=question.title, option=option.label if option else "전체")
    return Response(
        content,
        media_type=XLSX_MIME,
        headers={
            "Content-Disposition": f'attachment; filename="poll-dues-{post_id}-{question_id}.xlsx"',
            "Cache-Control": PRIVATE_CACHE_CONTROL,
        },
    )
