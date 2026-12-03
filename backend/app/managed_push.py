import hashlib
import json
from dataclasses import dataclass, field

from sqlalchemy import case, select, update
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app import push
from app.errors import AppException
from app.models.managed_push import ManagedPushDispatch, ManagedPushPolicy, ManagedPushPolicyTarget, ManagedPushRecipient
from app.models.notification import NotificationSetting, PushDelivery, PushToken
from app.models.post import Post
from app.models.post_extension import PostMutualAid, PostSuggestion
from app.models.user import User
from app.post_access import require_post_read
from app.notifications import MUTUAL_AID_MESSAGES
from app.security import utc_now

MUTUAL_AID_INTAKE = "mutual_aid_intake"
SUGGESTION_INTAKE = "suggestion_intake"
MUTUAL_AID_RESULT = "mutual_aid_result"
SUGGESTION_RESULT = "suggestion_result"
MANUAL = "manual"
INTAKE_PUSH_EVENT_TYPES = (MUTUAL_AID_INTAKE, SUGGESTION_INTAKE)
RESULT_PUSH_EVENT_TYPES = (MUTUAL_AID_RESULT, SUGGESTION_RESULT)
COUNCIL_PUSH_EVENT_TYPES = (*INTAKE_PUSH_EVENT_TYPES, *RESULT_PUSH_EVENT_TYPES)
MANAGED_PUSH_EVENT_TYPES = (*COUNCIL_PUSH_EVENT_TYPES, MANUAL)
MANAGED_PUSH_AUDIENCES = ("active_admins", "selected_admins", "selected_members", "author", "all_active", "selected")


@dataclass(frozen=True)
class PushAttempt:
    recipient_id: int
    title: str
    body: str
    data: dict[str, int | str]
    expo_deliveries: tuple[tuple[int, dict], ...] = field(repr=False)
    fcm_deliveries: tuple[tuple[int, push.FcmPushTarget], ...] = field(repr=False)


def _insert_ignoring_duplicate(db: Session, model, values: dict, keys: tuple[str, ...]):
    insert = sqlite_insert if db.get_bind().dialect.name == "sqlite" else postgres_insert
    statement = insert(model).values(**values).on_conflict_do_nothing(index_elements=keys).returning(model)
    return db.scalar(statement)


def get_push_policy(db: Session, event_type: str, *, lock: bool = False) -> ManagedPushPolicy:
    if event_type not in COUNCIL_PUSH_EVENT_TYPES:
        raise ValueError(f"Unknown managed council push event: {event_type}")
    policy = db.get(ManagedPushPolicy, event_type, with_for_update=lock, populate_existing=True)
    if policy is None:
        audience = "active_admins" if event_type in INTAKE_PUSH_EVENT_TYPES else "author"
        _insert_ignoring_duplicate(
            db, ManagedPushPolicy,
            {"event_type": event_type, "enabled": True, "audience": audience, "revision": 0}, ("event_type",),
        )
        policy = db.get(ManagedPushPolicy, event_type, with_for_update=lock, populate_existing=True)
    assert policy is not None
    return policy


def _add_recipients(
    db: Session,
    dispatch: ManagedPushDispatch,
    user_ids: list[int],
    notification_ids: dict[int, int] | None = None,
) -> None:
    dispatch.recipient_count = len(user_ids)
    if not user_ids:
        dispatch.status = "skipped"
        dispatch.reason = "no_recipients"
        return
    db.add_all(
        ManagedPushRecipient(dispatch_id=dispatch.id, user_id=user_id, notification_id=(notification_ids or {}).get(user_id))
        for user_id in user_ids
    )
    db.flush()


def enqueue_council_push(
    db: Session,
    *,
    event_type: str,
    post_id: int,
    actor_id: int,
    author_id: int | None,
    body: str,
    event_revision: int = 0,
    notification_ids: dict[int, int] | None = None,
) -> ManagedPushDispatch:
    policy = get_push_policy(db, event_type, lock=True)
    keys = ("event_type", "post_id", "event_revision")
    dispatch = _insert_ignoring_duplicate(
        db, ManagedPushDispatch,
        {
            "event_type": event_type, "post_id": post_id, "event_revision": event_revision,
            "policy_revision": policy.revision, "audience": policy.audience, "title": push.PUSH_TITLE,
            "body": body, "status": "queued" if policy.enabled else "skipped",
            "reason": None if policy.enabled else "policy_disabled",
        },
        keys,
    )
    if dispatch is None:
        return db.scalars(select(ManagedPushDispatch).where(
            ManagedPushDispatch.event_type == event_type,
            ManagedPushDispatch.post_id == post_id,
            ManagedPushDispatch.event_revision == event_revision,
        )).one()
    if not policy.enabled:
        return dispatch
    users = select(User.id).where(User.is_active.is_(True), User.id != actor_id)
    if policy.audience == "author":
        users = users.where(User.id == author_id)
    elif policy.audience in {"active_admins", "selected_admins"}:
        users = users.where(User.role == "admin")
    if policy.audience in {"selected_admins", "selected_members"}:
        users = users.where(User.id.in_(select(ManagedPushPolicyTarget.user_id).where(
            ManagedPushPolicyTarget.event_type == event_type,
        )))
    _add_recipients(
        db, dispatch, list(db.scalars(users.order_by(User.id).with_for_update(read=True, key_share=True))),
        notification_ids,
    )
    return dispatch


def enqueue_manual_push(
    db: Session,
    *,
    actor_id: int,
    title: str,
    body: str,
    audience: str,
    user_ids: list[int],
    request_id: str,
) -> tuple[ManagedPushDispatch, bool]:
    if audience not in {"all_active", "selected"}:
        raise ValueError("Unknown manual push audience")
    requester = db.scalar(select(User.id).where(
        User.id == actor_id, User.role == "admin", User.is_active.is_(True),
    ).with_for_update(read=True, key_share=True))
    if requester is None:
        raise AppException(403, "Admin permission required.", "FORBIDDEN")
    selected_ids = sorted(set(user_ids)) if audience == "selected" else []
    request_digest = hashlib.sha256(json.dumps(
        [title, body, audience, selected_ids], ensure_ascii=False, separators=(",", ":"),
    ).encode("utf-8")).hexdigest()
    request_id = str(request_id)
    dispatch = _insert_ignoring_duplicate(
        db, ManagedPushDispatch,
        {
            "event_type": MANUAL, "audience": audience, "title": title, "body": body, "created_by": actor_id,
            "request_id": request_id, "request_hash": request_digest,
        },
        ("created_by", "request_id"),
    )
    if dispatch is None:
        existing = db.scalars(select(ManagedPushDispatch).where(
            ManagedPushDispatch.created_by == actor_id, ManagedPushDispatch.request_id == request_id,
        )).one()
        if existing.request_hash != request_digest:
            raise AppException(409, "This request ID already belongs to a different push.", "IDEMPOTENCY_CONFLICT")
        return existing, False
    users = select(User.id).where(User.is_active.is_(True))
    if audience == "selected":
        users = users.where(User.id.in_(selected_ids))
    recipients = list(db.scalars(users.order_by(User.id).with_for_update(read=True, key_share=True)))
    if audience == "selected" and (not selected_ids or len(recipients) != len(selected_ids)):
        db.delete(dispatch)
        db.flush()
        raise AppException(422, "Some selected users are no longer active.", "INVALID_PUSH_RECIPIENTS")
    _add_recipients(db, dispatch, recipients)
    return dispatch, True


def cancel_pending_policy_pushes(db: Session, event_type: str, older_than_revision: int) -> None:
    db.flush()
    dispatches = list(db.scalars(select(ManagedPushDispatch).where(
        ManagedPushDispatch.event_type == event_type,
        ManagedPushDispatch.policy_revision < older_than_revision,
        ManagedPushDispatch.status.in_(("queued", "sending")),
    ).order_by(ManagedPushDispatch.id).with_for_update()))
    db.execute(update(ManagedPushRecipient).where(
        ManagedPushRecipient.dispatch_id.in_([dispatch.id for dispatch in dispatches]), ManagedPushRecipient.status == "queued",
    ).values(status="skipped", reason="policy_changed"))
    for dispatch in dispatches:
        _finish_dispatch(db, dispatch)


def _finish_dispatch(db: Session, dispatch: ManagedPushDispatch) -> None:
    db.flush()
    states = db.execute(select(ManagedPushRecipient.status, ManagedPushRecipient.reason).where(
        ManagedPushRecipient.dispatch_id == dispatch.id,
    ).distinct()).all()
    if any(status in {"queued", "sending"} for status, _ in states):
        return
    if all(status == "skipped" for status, _ in states):
        dispatch.status = "skipped"
        dispatch.reason = states[0].reason if len(states) == 1 else "no_recipients"
    else:
        dispatch.status = "complete"
        dispatch.reason = None


def _case_result_skip_reason(db: Session, dispatch: ManagedPushDispatch) -> str | None:
    extension = PostSuggestion if dispatch.event_type == SUGGESTION_RESULT else PostMutualAid
    current = db.execute(select(extension.revision, extension.status).where(
        extension.post_id == dispatch.post_id,
    )).one_or_none()
    if current is None:
        return "case_unavailable"
    if dispatch.event_type == SUGGESTION_RESULT:
        return "superseded" if current.revision != dispatch.event_revision else None

    if MUTUAL_AID_MESSAGES.get(current.status) != dispatch.body or current.revision < dispatch.event_revision:
        return "superseded"
    if current.revision == dispatch.event_revision:
        return None
    # Updating only the rejection reason increments the case revision but
    # creates no new outcome. Keep the original rejection in that case.
    newer_outcome = select(ManagedPushDispatch.id).where(
        ManagedPushDispatch.event_type == dispatch.event_type,
        ManagedPushDispatch.post_id == dispatch.post_id,
        ManagedPushDispatch.event_revision > dispatch.event_revision,
    )
    return "superseded" if db.scalar(select(newer_outcome.exists())) else None


def _skip_reason(
    db: Session, dispatch: ManagedPushDispatch, recipient: ManagedPushRecipient, policy: ManagedPushPolicy | None,
) -> str | None:
    if policy and not policy.enabled:
        return "policy_disabled"
    if policy and policy.revision != dispatch.policy_revision:
        return "policy_changed"
    if not (push.settings.expo_push_enabled or push.settings.fcm_send_enabled):
        return "provider_disabled"
    user = db.get(User, recipient.user_id, populate_existing=True)
    if user is None or not user.is_active:
        return "ineligible"
    if dispatch.audience in {"active_admins", "selected_admins"} and user.role != "admin":
        return "ineligible"
    if policy:
        if dispatch.audience == "selected_members" and db.get(
            ManagedPushPolicyTarget, (dispatch.event_type, recipient.user_id), populate_existing=True,
        ) is None:
            return "ineligible"
        post = db.get(Post, dispatch.post_id, populate_existing=True)
        if post is None or post.deleted_at is not None or post.status != "published":
            return "case_unavailable"
        if dispatch.audience == "selected_members":
            try:
                require_post_read(db, post, user)
            except AppException as exc:
                if exc.status_code in {403, 404}:
                    return "case_unavailable"
                raise
        if dispatch.audience == "author" and post.author_id != recipient.user_id:
            return "ineligible"
        if dispatch.event_type in RESULT_PUSH_EVENT_TYPES:
            result_reason = _case_result_skip_reason(db, dispatch)
            if result_reason:
                return result_reason
    else:
        requester = db.get(User, dispatch.created_by, populate_existing=True) if dispatch.created_by is not None else None
        if requester is None or not requester.is_active or requester.role != "admin":
            return "ineligible"
    preference = select(NotificationSetting.notify_council if policy else NotificationSetting.notify_notice)
    if db.scalar(preference.where(NotificationSetting.user_id == recipient.user_id)) is False:
        return "opted_out"
    return None


def _claim_recipient(
    db: Session, recipient_id: int, dispatch_id: int, event_type: str,
) -> PushAttempt | None:
    policy = get_push_policy(db, event_type, lock=True) if event_type != MANUAL else None
    dispatch = db.get(ManagedPushDispatch, dispatch_id, with_for_update=True, populate_existing=True)
    recipient = db.get(ManagedPushRecipient, recipient_id, with_for_update=True, populate_existing=True)
    if dispatch is None or recipient is None or recipient.status != "queued":
        return None
    reason = _skip_reason(db, dispatch, recipient, policy)
    tokens = []
    if reason is None:
        active_tokens = push.get_active_push_tokens(db, recipient.user_id, native_only=True)
        tokens = [token for token in active_tokens if push.push_provider_enabled(token.provider)]
        if active_tokens and not tokens:
            reason = "provider_disabled"
    if not tokens:
        recipient.status = "skipped"
        recipient.reason = reason or "no_device"
        _finish_dispatch(db, dispatch)
        return None

    data: dict[str, int | str] = {"notification_type": "admin_reply" if event_type == SUGGESTION_RESULT else "council"}
    if dispatch.post_id is not None:
        data["post_id"] = dispatch.post_id
    if recipient.notification_id is not None:
        data["notification_id"] = recipient.notification_id
    if event_type == MANUAL:
        data = {"notification_type": "manual"}
    deliveries = [
        PushDelivery(
            notification_id=recipient.notification_id, managed_push_recipient_id=recipient.id, push_token_id=token.id,
            token_snapshot="", platform=token.platform, provider=token.provider, status="pending", attempt_count=1,
        )
        for token in tokens
    ]
    recipient.status = "sending"
    dispatch.status = "sending"
    db.add_all(deliveries)
    db.flush()
    expo_deliveries = tuple(
        (delivery.id, push.push_message(token, dispatch.title, dispatch.body, data))
        for delivery, token in zip(deliveries, tokens, strict=True)
        if token.provider == "expo"
    )
    fcm_deliveries = tuple(
        (delivery.id, push.FcmPushTarget(token.id, recipient.user_id, token.token))
        for delivery, token in zip(deliveries, tokens, strict=True)
        if token.provider == "fcm"
    )
    return PushAttempt(recipient.id, dispatch.title, dispatch.body, data, expo_deliveries, fcm_deliveries)


def _recover_interrupted_sends(db: Session) -> int:
    stale_ids = list(db.scalars(select(ManagedPushRecipient.id).where(
        ManagedPushRecipient.status == "sending", ManagedPushRecipient.updated_at < utc_now() - push.SEND_STALE_AFTER,
    )))
    count = 0
    for recipient_id in stale_ids:
        recipient = db.get(ManagedPushRecipient, recipient_id, populate_existing=True)
        if recipient is None:
            continue
        dispatch = db.get(ManagedPushDispatch, recipient.dispatch_id, with_for_update=True, populate_existing=True)
        recipient = db.get(ManagedPushRecipient, recipient_id, with_for_update=True, populate_existing=True)
        if dispatch is None or recipient is None or recipient.status != "sending":
            continue
        db.execute(update(PushDelivery).where(
            PushDelivery.managed_push_recipient_id == recipient.id, PushDelivery.status == "pending",
        ).values(status="failed", error_code="outcome_unknown"))
        push.refresh_managed_push_recipient(db, recipient)
        _finish_dispatch(db, dispatch)
        count += 1
    db.commit()
    return count


def run_managed_pushes(db: Session, *, limit: int = 30) -> dict[str, int]:
    recovered = _recover_interrupted_sends(db)
    # Account deletion can remove the last recipient whose send is unfinished.
    pending_recipients = select(ManagedPushRecipient.id).where(
        ManagedPushRecipient.dispatch_id == ManagedPushDispatch.id,
        ManagedPushRecipient.status.in_(("queued", "sending")),
    )
    idle = db.scalars(select(ManagedPushDispatch).where(
        ManagedPushDispatch.status.in_(("queued", "sending")), ~pending_recipients.exists(),
    ).order_by(ManagedPushDispatch.id).with_for_update(skip_locked=True).limit(limit)).all()
    for dispatch in idle:
        _finish_dispatch(db, dispatch)
    db.commit()
    processed = 0
    for _ in range(limit):
        candidate = db.execute(select(
            ManagedPushRecipient.id, ManagedPushDispatch.id, ManagedPushDispatch.event_type,
        ).join(ManagedPushDispatch, ManagedPushDispatch.id == ManagedPushRecipient.dispatch_id).where(
            ManagedPushRecipient.status == "queued", ManagedPushDispatch.status.in_(("queued", "sending")),
        ).order_by(case((ManagedPushDispatch.event_type == MANUAL, 1), else_=0), ManagedPushRecipient.id).limit(1)).first()
        if candidate is None:
            break
        attempt = _claim_recipient(db, *candidate)
        db.commit()
        if attempt:
            results = push.send_managed_push(attempt.expo_deliveries)
            results.extend(
                push.send_fcm_delivery(db, delivery_id, target, attempt.title, attempt.body, attempt.data)
                for delivery_id, target in attempt.fcm_deliveries
            )
            dispatch = db.get(ManagedPushDispatch, candidate[1], with_for_update=True, populate_existing=True)
            recipient = db.get(ManagedPushRecipient, attempt.recipient_id, with_for_update=True, populate_existing=True)
            if dispatch is not None and recipient is not None and recipient.status == "sending":
                push.record_managed_push_results(db, recipient, results)
                _finish_dispatch(db, dispatch)
            db.commit()
        processed += 1
    return {"processed": processed, "recovered": recovered}
