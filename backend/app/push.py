import json
import logging
from dataclasses import dataclass, field
from datetime import timedelta
from urllib import error, request

from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app import fcm
from app.config import settings
from app.models.managed_push import ManagedPushRecipient
from app.models.notification import Notification, PushDelivery, PushToken
from app.models.user import User
from app.monitoring import send_operational_alert
from app.security import utc_now


EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts"
EXPO_PUSH_BATCH_LIMIT = 100
PUSH_TITLE = "AI·SW CAMPUS"
SEND_STALE_AFTER = timedelta(minutes=15)
MANAGED_RECEIPT_WINDOW = timedelta(hours=24)
MANAGED_RECEIPT_INTERVAL = timedelta(minutes=5)
logger = logging.getLogger(__name__)


def _post_json(url: str, payload: object) -> dict:
    req = request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Accept": "application/json", "Content-Type": "application/json"},
        method="POST",
    )
    with request.urlopen(req, timeout=5) as response:
        return json.loads(response.read().decode("utf-8"))


def _deactivate_invalid_token(token: PushToken, error_code: str | None) -> None:
    if error_code == "DeviceNotRegistered":
        token.is_active = False


def get_active_push_tokens(db: Session, user_id: int, *, native_only: bool = False) -> list[PushToken]:
    query = select(PushToken).where(PushToken.user_id == user_id, PushToken.is_active.is_(True))
    if native_only:
        query = query.where(PushToken.platform.in_(("android", "ios")))
    tokens = db.scalars(query).all()
    return [
        token for token in tokens
        if (
            token.provider == "expo" and token.token.startswith(("ExponentPushToken[", "ExpoPushToken["))
        ) or (
            token.provider == "fcm" and token.platform == "android"
        )
    ]


def push_provider_enabled(provider: str) -> bool:
    return {
        "expo": settings.expo_push_enabled,
        "fcm": settings.fcm_send_enabled,
    }.get(provider, False)


def push_message(token: PushToken, title: str, body: str, data: dict | None) -> dict:
    return {
        "to": token.token,
        "sound": "default",
        "title": title,
        "body": body,
        "data": data or {},
        **({"channelId": "default"} if token.platform == "android" else {}),
    }


def notification_push_data(notification: Notification) -> dict[str, int | str | None]:
    return {
        "notification_id": notification.id,
        "notification_type": notification.notification_type,
        "post_id": notification.post_id,
        "event_id": notification.event_id,
    }


@dataclass(frozen=True)
class ManagedPushResult:
    delivery_id: int
    status: str
    ticket_id: str | None = None
    error_code: str | None = None


@dataclass(frozen=True)
class FcmPushTarget:
    token_id: int
    user_id: int
    token: str = field(repr=False)


def _managed_error_code(payload: dict) -> str:
    details = payload.get("details")
    code = details.get("error") if isinstance(details, dict) else None
    return {
        "DeviceNotRegistered": "device_not_registered",
        "InvalidCredentials": "provider_setup_required",
        "MismatchSenderId": "provider_setup_required",
        "MessageTooBig": "message_too_big",
        "MessageRateExceeded": "provider_rate_limit",
    }.get(code if isinstance(code, str) else None, "provider_rejected")


def send_managed_push(deliveries: tuple[tuple[int, dict], ...]) -> list[ManagedPushResult]:
    results = []
    for offset in range(0, len(deliveries), EXPO_PUSH_BATCH_LIMIT):
        batch = deliveries[offset:offset + EXPO_PUSH_BATCH_LIMIT]
        try:
            response = _post_json(EXPO_PUSH_URL, [message for _, message in batch])
        except error.HTTPError as exc:
            if exc.code in {401, 403}:
                code = "provider_setup_required"
            elif exc.code == 429:
                code = "provider_rate_limit"
            elif exc.code in {400, 413}:
                code = "provider_rejected"
            else:
                code = "outcome_unknown"
            results.extend(ManagedPushResult(delivery_id, "failed", error_code=code) for delivery_id, _ in batch)
            continue
        except (OSError, ValueError):
            results.extend(ManagedPushResult(delivery_id, "failed", error_code="outcome_unknown") for delivery_id, _ in batch)
            continue
        tickets = response.get("data") if isinstance(response, dict) else None
        for index, (delivery_id, _) in enumerate(batch):
            ticket = tickets[index] if isinstance(tickets, list) and index < len(tickets) else None
            if isinstance(ticket, dict) and ticket.get("status") == "error":
                results.append(ManagedPushResult(delivery_id, "failed", error_code=_managed_error_code(ticket)))
            elif isinstance(ticket, dict) and ticket.get("status") == "ok" and isinstance(ticket.get("id"), str) and ticket["id"]:
                results.append(ManagedPushResult(delivery_id, "sent", ticket_id=ticket["id"]))
            else:
                results.append(ManagedPushResult(delivery_id, "failed", error_code="outcome_unknown"))
    return results


def send_fcm_delivery(
    db: Session, delivery_id: int, target: FcmPushTarget, title: str, body: str, data: dict,
) -> ManagedPushResult:
    # The caller has committed the dispatch claim. Hold only the device lock for the request.
    with db.begin():
        token = db.get(PushToken, target.token_id, populate_existing=True, with_for_update=True)
        if (
            token is None
            or token.provider != "fcm"
            or token.platform != "android"
            or not token.is_active
            or token.user_id != target.user_id
            or token.token != target.token
        ):
            return ManagedPushResult(delivery_id, "failed", error_code="ineligible")

        outcome = fcm.send_fcm(target.token, title, body, data)
        if outcome.status == "accepted":
            return ManagedPushResult(delivery_id, "accepted")
        code = "outcome_unknown" if outcome.status == "unknown" else outcome.error_code or "provider_rejected"
        if code == "device_not_registered":
            token.is_active = False
        return ManagedPushResult(delivery_id, "failed", error_code=code)


def refresh_managed_push_recipient(db: Session, recipient: ManagedPushRecipient) -> None:
    db.flush()
    attempts = db.execute(select(PushDelivery.status, PushDelivery.error_code).where(
        PushDelivery.managed_push_recipient_id == recipient.id,
    )).all()
    states = {status for status, _ in attempts}
    codes = {code for _, code in attempts if code}
    recipient.reason = None
    if "pending" in states:
        recipient.status = "sending"
    elif "sent" in states:
        recipient.status = "sent"
    elif "delivered" in states:
        recipient.status = "delivered"
    elif "accepted" in states:
        recipient.status = "accepted"
    elif codes & {"outcome_unknown", "receipt_unavailable"}:
        recipient.status = "unknown"
        recipient.reason = "outcome_unknown" if "outcome_unknown" in codes else "receipt_unavailable"
    else:
        recipient.status = "failed"
        recipient.reason = next(iter(codes)) if len(codes) == 1 else "provider_rejected"


def _apply_push_result(db: Session, attempt: PushDelivery, user_id: int, result: ManagedPushResult) -> None:
    attempt.status = result.status
    attempt.ticket_id = result.ticket_id
    attempt.error_code = result.error_code
    attempt.updated_at = utc_now()
    if attempt.provider != "expo" or result.error_code != "device_not_registered" or attempt.push_token_id is None:
        return

    token = db.get(PushToken, attempt.push_token_id, populate_existing=True, with_for_update=True)
    if token is None or token.user_id != user_id or token.provider != attempt.provider:
        return
    token.is_active = False


def record_managed_push_results(
    db: Session, recipient: ManagedPushRecipient, results: list[ManagedPushResult],
) -> None:
    by_id = {result.delivery_id: result for result in results}
    attempts = db.scalars(select(PushDelivery).where(
        PushDelivery.managed_push_recipient_id == recipient.id, PushDelivery.id.in_(by_id),
    )).all()
    for attempt in attempts:
        _apply_push_result(db, attempt, recipient.user_id, by_id[attempt.id])
    refresh_managed_push_recipient(db, recipient)


def send_push_to_user(
    db: Session,
    user_id: int,
    title: str,
    body: str,
    data: dict | None = None,
    *,
    notification_id: int | None = None,
) -> None:
    expo_deliveries = []
    for token in get_active_push_tokens(db, user_id):
        if token.provider == "expo":
            if settings.expo_push_enabled:
                delivery = PushDelivery(notification_id=notification_id, push_token_id=token.id, token_snapshot=token.token)
                db.add(delivery)
                expo_deliveries.append((token, delivery))
        elif notification_id is not None:
            # The scheduler can reconstruct the normal alert from the committed notification.
            db.add(PushDelivery(
                notification_id=notification_id, push_token_id=token.id, token_snapshot="",
                platform=token.platform, provider="fcm",
            ))
    if expo_deliveries:
        db.flush()
        _send_expo_to_user(user_id, title, body, data, expo_deliveries)


def _send_expo_to_user(
    user_id: int, title: str, body: str, data: dict | None,
    attempts: list[tuple[PushToken, PushDelivery]],
) -> None:
    messages = [push_message(token, title, body, data) for token, _ in attempts]

    result = None
    last_error = None
    for _ in range(2):
        for _, delivery in attempts:
            delivery.attempt_count += 1
            delivery.updated_at = utc_now()
        try:
            result = _post_json(EXPO_PUSH_URL, messages)
            break
        except (OSError, ValueError, error.URLError) as exc:
            last_error = str(exc)[:1000]
            logger.warning("Expo push send attempt failed for user %s: %s", user_id, exc)

    if result is None:
        for _, delivery in attempts:
            delivery.status = "failed"
            delivery.error_message = last_error or "Unknown Expo push error"
        send_operational_alert(
            "push.send.failed",
            context={"delivery_count": len(attempts)},
        )
        return

    tickets = result.get("data", []) if isinstance(result, dict) else []
    rejected = 0
    for index, (token, delivery) in enumerate(attempts):
        ticket = tickets[index] if index < len(tickets) and isinstance(tickets[index], dict) else {}
        if ticket.get("status") == "ok":
            delivery.status = "sent"
            delivery.ticket_id = ticket.get("id")
            delivery.error_message = None
        else:
            rejected += 1
            details = ticket.get("details") if isinstance(ticket.get("details"), dict) else {}
            error_code = details.get("error")
            delivery.status = "failed"
            delivery.error_message = str(ticket.get("message") or error_code or "Expo rejected push")[:1000]
            _deactivate_invalid_token(token, error_code)
    if rejected:
        send_operational_alert(
            "push.ticket.rejected",
            context={"delivery_count": len(attempts), "failed_count": rejected},
        )


def _send_ordinary_fcm_delivery(db: Session, delivery: PushDelivery) -> None:
    notification = db.scalar(
        select(Notification).join(User, User.id == Notification.user_id).where(
            Notification.id == delivery.notification_id, User.is_active.is_(True),
        )
    )
    token = (
        db.get(PushToken, delivery.push_token_id, populate_existing=True)
        if delivery.push_token_id is not None else None
    )
    if (
        notification is None
        or token is None
        or token.provider != "fcm"
        or token.platform != "android"
        or not token.is_active
        or notification.user_id != token.user_id
    ):
        delivery.status = "failed"
        delivery.error_code = "ineligible"
        db.commit()
        return

    delivery_id = delivery.id
    target = FcmPushTarget(token.id, notification.user_id, token.token)
    body, data = notification.message, notification_push_data(notification)
    # Commit ownership of the attempt before the request. An interrupted request is never repeated.
    db.commit()
    result = send_fcm_delivery(db, delivery_id, target, PUSH_TITLE, body, data)
    current = db.get(PushDelivery, delivery_id, populate_existing=True, with_for_update=True)
    if current is not None and current.status == "pending":
        _apply_push_result(db, current, target.user_id, result)
    db.commit()


def run_ordinary_fcm_pushes(db: Session, *, limit: int = 30) -> dict[str, int]:
    now = utc_now()
    cutoff = now - SEND_STALE_AFTER
    pending = (
        PushDelivery.provider == "fcm", PushDelivery.managed_push_recipient_id.is_(None),
        PushDelivery.status == "pending",
    )
    unclaimed = (*pending, PushDelivery.attempt_count == 0)
    recovered = db.execute(update(PushDelivery).where(
        *pending, PushDelivery.attempt_count > 0, PushDelivery.updated_at <= cutoff,
    ).values(status="failed", error_code="outcome_unknown", updated_at=now)).rowcount
    expired = db.execute(update(PushDelivery).where(
        *unclaimed, PushDelivery.created_at <= cutoff,
    ).values(status="failed", error_code="delivery_expired", updated_at=now)).rowcount
    disabled = 0
    if not settings.fcm_send_enabled:
        disabled = db.execute(update(PushDelivery).where(*unclaimed).values(
            status="failed", error_code="provider_disabled", updated_at=now,
        )).rowcount
    db.commit()

    processed = 0
    if settings.fcm_send_enabled:
        for _ in range(limit):
            ready = select(PushDelivery.id).where(
                *unclaimed, PushDelivery.created_at > utc_now() - SEND_STALE_AFTER,
            )
            delivery_id = db.scalar(ready.order_by(PushDelivery.id).limit(1).with_for_update(skip_locked=True))
            if delivery_id is None:
                db.rollback()
                break
            claim = update(PushDelivery).where(
                *unclaimed, PushDelivery.id == delivery_id,
            ).values(attempt_count=1, updated_at=utc_now()).returning(PushDelivery)
            delivery = db.scalar(claim.execution_options(populate_existing=True))
            if delivery is None:
                db.rollback()
                continue
            _send_ordinary_fcm_delivery(db, delivery)
            processed += 1
    return {"processed": processed, "recovered": recovered, "expired": expired, "disabled": disabled}


def _refresh_managed_receipt_recipients(db: Session, recipient_ids: set[int]) -> None:
    for recipient_id in sorted(recipient_ids):
        recipient = db.get(ManagedPushRecipient, recipient_id, with_for_update=True)
        if recipient is not None:
            refresh_managed_push_recipient(db, recipient)


def sync_push_receipts(db: Session, *, limit: int = 300, managed_only: bool = False) -> dict:
    now = utc_now()
    expiring = db.scalars(select(PushDelivery).where(
        PushDelivery.provider == "expo",
        PushDelivery.status == "sent",
        PushDelivery.managed_push_recipient_id.is_not(None),
        PushDelivery.created_at <= now - MANAGED_RECEIPT_WINDOW,
    ).with_for_update(skip_locked=True).limit(limit)).all()
    expired_recipient_ids = set()
    for delivery in expiring:
        delivery.status = "failed"
        delivery.error_code = "receipt_unavailable"
        expired_recipient_ids.add(delivery.managed_push_recipient_id)
    if expired_recipient_ids:
        _refresh_managed_receipt_recipients(db, expired_recipient_ids)
        db.commit()

    due = PushDelivery.updated_at <= now - MANAGED_RECEIPT_INTERVAL
    managed = PushDelivery.managed_push_recipient_id.is_not(None)
    receipt_filter = managed & due if managed_only else or_(~managed, due)
    deliveries = db.scalars(
        select(PushDelivery)
        .where(
            PushDelivery.provider == "expo",
            PushDelivery.status == "sent",
            PushDelivery.ticket_id.is_not(None),
            PushDelivery.receipt_checked_at.is_(None),
            receipt_filter,
            or_(~managed, PushDelivery.created_at > now - MANAGED_RECEIPT_WINDOW),
        )
        .order_by(PushDelivery.updated_at.asc(), PushDelivery.id.asc())
        .with_for_update(skip_locked=True)
        .limit(limit)
    ).all()
    if not deliveries:
        return {"checked": 0, "delivered": 0, "failed": 0}

    try:
        result = _post_json(EXPO_RECEIPTS_URL, {"ids": [item.ticket_id for item in deliveries]})
    except (OSError, ValueError, error.URLError) as exc:
        logger.warning("Expo receipt sync failed: %s", exc)
        send_operational_alert(
            "push.receipt_sync.failed",
            context={"delivery_count": len(deliveries)},
        )
        db.rollback()
        return {"checked": 0, "delivered": 0, "failed": 0, "error": "receipt_sync_failed"}

    receipts = result.get("data", {}) if isinstance(result, dict) else {}
    delivered = 0
    failed = 0
    touched_recipients = set()
    token_by_id = {
        token.id: token
        for token in db.scalars(
            select(PushToken).where(
                PushToken.provider == "expo", PushToken.id.in_([item.push_token_id for item in deliveries if item.push_token_id]),
            )
        ).all()
    }
    for delivery in deliveries:
        receipt = receipts.get(delivery.ticket_id) if isinstance(receipts, dict) else None
        if not isinstance(receipt, dict):
            if delivery.managed_push_recipient_id is not None:
                delivery.updated_at = now
            continue
        delivery.receipt_checked_at = utc_now()
        delivery.updated_at = utc_now()
        if receipt.get("status") == "ok":
            delivery.status = "delivered"
            delivered += 1
        else:
            details = receipt.get("details") if isinstance(receipt.get("details"), dict) else {}
            error_code = details.get("error")
            delivery.status = "failed"
            if delivery.managed_push_recipient_id is not None:
                delivery.error_code = _managed_error_code(receipt)
            else:
                delivery.error_message = str(receipt.get("message") or error_code or "Expo receipt error")[:1000]
            token = token_by_id.get(delivery.push_token_id)
            if token is not None:
                recipient = db.get(ManagedPushRecipient, delivery.managed_push_recipient_id) if delivery.managed_push_recipient_id else None
                if recipient is None or recipient.user_id == token.user_id:
                    _deactivate_invalid_token(token, error_code)
            failed += 1
        if delivery.managed_push_recipient_id is not None:
            touched_recipients.add(delivery.managed_push_recipient_id)
    _refresh_managed_receipt_recipients(db, touched_recipients)
    db.commit()
    if failed:
        send_operational_alert(
            "push.receipt.failed",
            context={"checked_count": delivered + failed, "failed_count": failed},
        )
    return {"checked": delivered + failed, "delivered": delivered, "failed": failed}
