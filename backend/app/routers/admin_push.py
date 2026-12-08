import math
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.audit import log_admin_action
from app.deps import get_db, require_admin
from app.errors import AppException
from app.managed_push import (
    COUNCIL_PUSH_EVENT_TYPES,
    INTAKE_PUSH_EVENT_TYPES,
    SUGGESTION_RESULT,
    cancel_pending_policy_pushes,
    enqueue_manual_push,
    get_push_policy,
)
from app.models.managed_push import (
    ManagedPushDispatch,
    ManagedPushPolicy,
    ManagedPushPolicyTarget,
    ManagedPushRecipient,
)
from app.models.notification import PushDelivery
from app.models.user import User
from app.rate_limit import enforce_rate_limit
from app.response import success_response
from app.text_search import contains, search_pattern


router = APIRouter(dependencies=[Depends(require_admin)])

AutomaticEvent = Literal["mutual_aid_intake", "suggestion_intake", "mutual_aid_result", "suggestion_result"]
HistoryEvent = Literal["intake", "mutual_aid_intake", "suggestion_intake", "mutual_aid_result", "suggestion_result", "manual"]
HistoryStatus = Literal["pending", "accepted", "delivered", "partial", "failed", "unknown", "skipped"]
Audience = Literal["active_admins", "selected_admins", "selected_members", "author"]
PositiveId = Annotated[int, Field(gt=0)]

HISTORY_STATUSES = ("pending", "accepted", "delivered", "partial", "failed", "unknown", "skipped")
UNKNOWN_ERRORS = ("outcome_unknown", "receipt_unavailable")
PUBLIC_ERROR_CODES = {
    *UNKNOWN_ERRORS,
    "device_not_registered",
    "provider_setup_required",
    "provider_disabled",
    "fcm_sender_mismatch",
    "ineligible",
    "message_too_big",
    "provider_rate_limit",
    "provider_rejected",
}
SEOUL = ZoneInfo("Asia/Seoul")


class PolicyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool
    audience: Audience
    recipient_ids: list[PositiveId] = Field(default_factory=list, max_length=500)
    admin_ids: list[PositiveId] = Field(default_factory=list, max_length=500)
    revision: int = Field(ge=0)


class ManualPushCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_id: UUID
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
    audience: Literal["all_active", "selected"]
    user_ids: list[PositiveId] = Field(default_factory=list, max_length=500)


def _pagination(page: int, size: int, total: int) -> dict:
    return {"page": page, "size": size, "total": total, "total_pages": math.ceil(total / size)}


def _default_audience(event_type: str) -> str:
    return "active_admins" if event_type in INTAKE_PUSH_EVENT_TYPES else "author"


def _policy_payload(event_type: str, policy: ManagedPushPolicy | None, recipients: dict[int, str]) -> dict:
    recipient_ids = list(recipients)
    return {
        "event_type": event_type,
        "enabled": policy.enabled if policy else True,
        "audience": policy.audience if policy else _default_audience(event_type),
        "revision": policy.revision if policy else 0,
        "recipient_ids": recipient_ids,
        "admin_ids": recipient_ids,
        "recipients": [{"id": user_id, "nickname": nickname} for user_id, nickname in recipients.items()],
    }


@router.get("/policies")
def list_policies(db: Session = Depends(get_db)):
    policies = {policy.event_type: policy for policy in db.scalars(select(ManagedPushPolicy))}
    targets: defaultdict[str, dict[int, str]] = defaultdict(dict)
    for event_type, user_id, nickname in db.execute(
        select(ManagedPushPolicyTarget.event_type, ManagedPushPolicyTarget.user_id, User.nickname)
        .join(User, User.id == ManagedPushPolicyTarget.user_id)
        .order_by(ManagedPushPolicyTarget.user_id)
    ):
        targets[event_type][user_id] = nickname
    return success_response([_policy_payload(event, policies.get(event), targets[event]) for event in COUNCIL_PUSH_EVENT_TYPES])


@router.put("/policies/{event_type}")
def update_policy(
    event_type: AutomaticEvent,
    payload: PolicyUpdate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
):
    is_intake = event_type in INTAKE_PUSH_EVENT_TYPES
    if (is_intake and payload.audience == "author") or (not is_intake and payload.audience != "author"):
        raise AppException(422, "This audience does not apply to this event.", "INVALID_PUSH_AUDIENCE")
    has_recipient_ids = "recipient_ids" in payload.model_fields_set
    if has_recipient_ids and "admin_ids" in payload.model_fields_set and set(payload.recipient_ids) != set(payload.admin_ids):
        raise AppException(422, "Conflicting target account lists.", "INVALID_PUSH_RECIPIENTS")
    requested = set(payload.recipient_ids if has_recipient_ids else payload.admin_ids)
    is_selected = payload.audience in {"selected_admins", "selected_members"}
    if not is_selected and requested:
        raise AppException(422, "Select a designated audience before specifying recipients.", "INVALID_PUSH_AUDIENCE")

    recipients: dict[int, str] = {}
    if is_selected:
        candidates = select(User.id, User.nickname).where(User.id.in_(requested), User.is_active.is_(True))
        if payload.audience == "selected_admins":
            candidates = candidates.where(User.role == "admin")
        recipients = {
            user_id: nickname
            for user_id, nickname in db.execute(candidates.order_by(User.id).with_for_update(read=True, key_share=True))
        }
        if payload.enabled and (not requested or recipients.keys() != requested):
            target = "administrator" if payload.audience == "selected_admins" else "member account"
            raise AppException(422, f"Choose at least one active {target}.", "INVALID_PUSH_RECIPIENTS")

    policy = get_push_policy(db, event_type, lock=True)
    if policy.revision != payload.revision:
        raise AppException(409, "This policy changed. Reload it before saving.", "PUSH_POLICY_CONFLICT")

    existing_targets = list(db.scalars(
        select(ManagedPushPolicyTarget).where(ManagedPushPolicyTarget.event_type == event_type)
        .order_by(ManagedPushPolicyTarget.user_id)
    ))
    old_ids = [target.user_id for target in existing_targets]
    recipient_ids = list(recipients)
    if (policy.enabled, policy.audience, old_ids) == (payload.enabled, payload.audience, recipient_ids):
        return success_response(_policy_payload(event_type, policy, recipients))

    previous = {
        "enabled": policy.enabled,
        "audience": policy.audience,
        "revision": policy.revision,
        "recipient_count": len(old_ids),
    }
    policy.enabled = payload.enabled
    policy.audience = payload.audience
    policy.revision += 1
    for target in existing_targets:
        if target.user_id not in recipient_ids:
            db.delete(target)
    db.add_all(ManagedPushPolicyTarget(event_type=event_type, user_id=user_id) for user_id in recipient_ids if user_id not in old_ids)
    cancel_pending_policy_pushes(db, event_type, policy.revision)
    result = _policy_payload(event_type, policy, recipients)
    log_admin_action(
        db,
        actor_id=actor.id,
        action="push.policy.update",
        target_type="push_policy",
        details={
            "event_type": event_type,
            "before": previous,
            "after": {**{key: result[key] for key in ("enabled", "audience", "revision")}, "recipient_count": len(recipient_ids)},
        },
    )
    db.commit()
    return success_response(result)


@router.get("/audience")
def list_audience(
    kind: Literal["admins", "all"] = "all",
    search: str | None = Query(None, max_length=80),
    recipient_id: int | None = Query(None, gt=0),
    page: int = Query(1, ge=1),
    size: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
):
    filters = [User.is_active.is_(True)]
    if kind == "admins":
        filters.append(User.role == "admin")
    if recipient_id is not None:
        filters.append(User.id == recipient_id)
    pattern = search_pattern(search)
    if pattern:
        filters.append(or_(contains(User.username, pattern), contains(User.nickname, pattern)))
    total = db.scalar(select(func.count(User.id)).where(*filters)) or 0
    rows = db.execute(
        select(User.id, User.username, User.nickname, User.role).where(*filters)
        .order_by(User.nickname, User.id).offset((page - 1) * size).limit(size)
    )
    return success_response([dict(row._mapping) for row in rows], pagination=_pagination(page, size, total))


def _is_unknown_device():
    return and_(PushDelivery.status == "failed", PushDelivery.error_code.in_(UNKNOWN_ERRORS))


def _recipient_statuses():
    recipient_id = PushDelivery.managed_push_recipient_id
    devices = (
        select(
            recipient_id.label("recipient_id"),
            func.sum(case((PushDelivery.status.in_(("pending", "sent")), 1), else_=0)).label("pending"),
            func.sum(case((PushDelivery.status == "accepted", 1), else_=0)).label("accepted"),
            func.sum(case((PushDelivery.status == "delivered", 1), else_=0)).label("delivered"),
            func.sum(case((_is_unknown_device(), 1), else_=0)).label("unknown"),
            func.sum(case((and_(PushDelivery.status == "failed", or_(
                PushDelivery.error_code.is_(None), PushDelivery.error_code.notin_(UNKNOWN_ERRORS)
            )), 1), else_=0)).label("failed"),
        )
        .where(recipient_id.is_not(None))
        .group_by(recipient_id)
        .subquery()
    )
    status = case(
        (devices.c.pending > 0, "pending"),
        (and_(or_(devices.c.accepted > 0, devices.c.delivered > 0), or_(devices.c.failed > 0, devices.c.unknown > 0)), "partial"),
        (devices.c.accepted > 0, "accepted"),
        (devices.c.delivered > 0, "delivered"),
        (devices.c.unknown > 0, "unknown"),
        (devices.c.failed > 0, "failed"),
        (ManagedPushRecipient.status.in_(("queued", "sending", "sent")), "pending"),
        else_=ManagedPushRecipient.status,
    )
    return (
        select(ManagedPushRecipient.id.label("recipient_id"), ManagedPushRecipient.dispatch_id, status.label("status"))
        .outerjoin(devices, devices.c.recipient_id == ManagedPushRecipient.id)
        .subquery()
    )


def _history_query():
    recipients = _recipient_statuses()
    aggregated = (
        select(
            recipients.c.dispatch_id,
            func.count().label("recipients"),
            *(func.sum(case((recipients.c.status == status, 1), else_=0)).label(status) for status in HISTORY_STATUSES),
        )
        .group_by(recipients.c.dispatch_id)
        .subquery()
    )
    counts = {name: func.coalesce(aggregated.c[name], 0).label(name) for name in ("recipients", *HISTORY_STATUSES)}
    status = case(
        (ManagedPushDispatch.status == "skipped", "skipped"),
        (or_(ManagedPushDispatch.status.in_(("queued", "sending")), counts["pending"] > 0), "pending"),
        (or_(counts["partial"] > 0, and_(
            or_(counts["accepted"] > 0, counts["delivered"] > 0),
            or_(counts["failed"] > 0, counts["unknown"] > 0)
        )), "partial"),
        (counts["accepted"] > 0, "accepted"),
        (counts["delivered"] > 0, "delivered"),
        (counts["unknown"] > 0, "unknown"),
        (counts["failed"] > 0, "failed"),
        (and_(ManagedPushDispatch.status == "complete", ManagedPushDispatch.recipient_count > 0, counts["recipients"] == 0), "unknown"),
        else_="skipped",
    )
    query = (
        select(ManagedPushDispatch, User.nickname.label("actor_nickname"), status.label("summary_status"), *counts.values())
        .outerjoin(aggregated, aggregated.c.dispatch_id == ManagedPushDispatch.id)
        .outerjoin(User, and_(User.id == ManagedPushDispatch.created_by, ManagedPushDispatch.event_type == "manual"))
    )
    return query, status


def _history_payload(row) -> dict:
    dispatch = row[0]
    counts = {name: row._mapping[name] for name in HISTORY_STATUSES}
    current_recipients = row.recipients
    counts["recipients"] = max(current_recipients, dispatch.recipient_count)
    counts["removed"] = counts["recipients"] - current_recipients
    return {
        "id": dispatch.id,
        "event_type": dispatch.event_type,
        "post_id": dispatch.post_id,
        "title": dispatch.title,
        "body": dispatch.body,
        "created_at": dispatch.created_at,
        "actor_nickname": row.actor_nickname,
        "status": row.summary_status,
        "reason": dispatch.reason,
        "audience": dispatch.audience,
        "policy_revision": dispatch.policy_revision,
        "counts": counts,
    }


@router.get("/history")
def list_history(
    event_type: HistoryEvent | None = None,
    status: HistoryStatus | None = None,
    post_id: int | None = Query(None, gt=0),
    from_date: date | None = None,
    to_date: date | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
):
    if from_date is not None and to_date is not None and from_date > to_date:
        raise AppException(422, "Choose a valid date range.", "INVALID_DATE_RANGE")
    query, status_column = _history_query()
    if event_type == "intake":
        query = query.where(ManagedPushDispatch.event_type.in_(INTAKE_PUSH_EVENT_TYPES))
    elif event_type is not None:
        query = query.where(ManagedPushDispatch.event_type == event_type)
    if status is not None:
        query = query.where(status_column == status)
    if post_id is not None:
        query = query.where(ManagedPushDispatch.post_id == post_id)
    if from_date is not None and from_date != date.min:
        start = datetime.combine(from_date, time.min, tzinfo=SEOUL).astimezone(timezone.utc).replace(tzinfo=None)
        query = query.where(ManagedPushDispatch.created_at >= start)
    if to_date is not None and to_date != date.max:
        end = datetime.combine(to_date + timedelta(days=1), time.min, tzinfo=SEOUL).astimezone(timezone.utc).replace(tzinfo=None)
        query = query.where(ManagedPushDispatch.created_at < end)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.execute(
        query.order_by(ManagedPushDispatch.created_at.desc(), ManagedPushDispatch.id.desc())
        .offset((page - 1) * size).limit(size)
    )
    return success_response([_history_payload(row) for row in rows], pagination=_pagination(page, size, total))


@router.get("/history/{dispatch_id}")
def get_history(
    dispatch_id: int,
    recipient_page: int = Query(1, ge=1),
    recipient_size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query, _ = _history_query()
    row = db.execute(query.where(ManagedPushDispatch.id == dispatch_id)).one_or_none()
    if row is None:
        raise AppException(404, "Push dispatch not found.", "NOT_FOUND")
    result = _history_payload(row)
    statuses = _recipient_statuses()
    rows = db.execute(
        select(ManagedPushRecipient, User.nickname, User.username, statuses.c.status)
        .join(User, User.id == ManagedPushRecipient.user_id)
        .join(statuses, statuses.c.recipient_id == ManagedPushRecipient.id)
        .where(ManagedPushRecipient.dispatch_id == dispatch_id)
        .order_by(ManagedPushRecipient.id).offset((recipient_page - 1) * recipient_size).limit(recipient_size)
    ).all()
    deliveries = defaultdict(list)
    recipient_ids = [recipient.id for recipient, *_fields in rows]
    for delivery in db.scalars(
        select(PushDelivery).where(PushDelivery.managed_push_recipient_id.in_(recipient_ids)).order_by(PushDelivery.id)
    ):
        code = delivery.error_code
        deliveries[delivery.managed_push_recipient_id].append({
            "platform": delivery.platform,
            "provider": delivery.provider,
            "status": "unknown" if code in UNKNOWN_ERRORS else delivery.status,
            "error_code": code if code in PUBLIC_ERROR_CODES or code is None else "provider_error",
            "checked_at": delivery.receipt_checked_at,
        })
    anonymous_recipient = result["event_type"] == SUGGESTION_RESULT
    result["recipients"] = [
        {
            "user_id": None if anonymous_recipient else recipient.user_id,
            "nickname": None if anonymous_recipient else nickname,
            "username": None if anonymous_recipient else username,
            "status": status, "reason": recipient.reason, "deliveries": deliveries[recipient.id],
        }
        for recipient, nickname, username, status in rows
    ]
    result["recipient_pagination"] = _pagination(recipient_page, recipient_size, row.recipients)
    return success_response(result)


@router.post("/manual")
def create_manual_push(
    payload: ManualPushCreate,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
):
    if bool(payload.user_ids) != (payload.audience == "selected"):
        raise AppException(422, "Choose the audience before sending.", "INVALID_PUSH_RECIPIENTS")
    enforce_rate_limit(request, action="admin.push.manual", subject=str(actor.id), limit=5, ip_limit=15, window_seconds=60)
    dispatch, created = enqueue_manual_push(
        db, actor_id=actor.id, title=payload.title, body=payload.body,
        audience=payload.audience, user_ids=sorted(set(payload.user_ids)), request_id=str(payload.request_id),
    )
    if created:
        log_admin_action(
            db, actor_id=actor.id, action="push.manual.enqueue", target_type="push_dispatch", target_id=dispatch.id,
            details={"audience": payload.audience, "selected_count": len(set(payload.user_ids))},
        )
    db.commit()
    query, _ = _history_query()
    return success_response(_history_payload(db.execute(query.where(ManagedPushDispatch.id == dispatch.id)).one()))
