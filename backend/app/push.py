import json
import logging
from dataclasses import dataclass
from datetime import timedelta
from urllib import error, request

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.managed_push import ManagedPushRecipient
from app.models.notification import PushDelivery, PushToken
from app.monitoring import send_operational_alert
from app.security import utc_now


EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts"
EXPO_PUSH_BATCH_LIMIT = 100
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
    return [token for token in tokens if token.token.startswith(("ExponentPushToken[", "ExpoPushToken["))]


def push_message(token: PushToken, title: str, body: str, data: dict | None) -> dict:
    return {
        "to": token.token,
        "sound": "default",
        "title": title,
        "body": body,
        "data": data or {},
        **({"channelId": "default"} if token.platform == "android" else {}),
    }


@dataclass(frozen=True)
class ManagedPushResult:
    delivery_id: int
    status: str
    ticket_id: str | None = None
    error_code: str | None = None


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
    elif codes & {"outcome_unknown", "receipt_unavailable"}:
        recipient.status = "unknown"
        recipient.reason = "outcome_unknown" if "outcome_unknown" in codes else "receipt_unavailable"
    else:
        recipient.status = "failed"
        recipient.reason = next(iter(codes)) if len(codes) == 1 else "provider_rejected"


def record_managed_push_results(
    db: Session, recipient: ManagedPushRecipient, results: list[ManagedPushResult],
) -> None:
    by_id = {result.delivery_id: result for result in results}
    attempts = db.scalars(select(PushDelivery).where(PushDelivery.id.in_(by_id))).all()
    for attempt in attempts:
        result = by_id[attempt.id]
        attempt.status = result.status
        attempt.ticket_id = result.ticket_id
        attempt.error_code = result.error_code
        attempt.updated_at = utc_now()
        if result.error_code == "device_not_registered" and attempt.push_token_id is not None:
            token = db.get(PushToken, attempt.push_token_id)
            if token is not None and token.user_id == recipient.user_id:
                token.is_active = False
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
    if not settings.expo_push_enabled:
        return

    tokens = get_active_push_tokens(db, user_id)
    if not tokens:
        return

    deliveries = [
        PushDelivery(
            notification_id=notification_id,
            push_token_id=token.id,
            token_snapshot=token.token,
            status="pending",
        )
        for token in tokens
    ]
    db.add_all(deliveries)
    db.flush()
    messages = [push_message(token, title, body, data) for token in tokens]

    result = None
    last_error = None
    for _ in range(2):
        for delivery in deliveries:
            delivery.attempt_count += 1
            delivery.updated_at = utc_now()
        try:
            result = _post_json(EXPO_PUSH_URL, messages)
            break
        except (OSError, ValueError, error.URLError) as exc:
            last_error = str(exc)[:1000]
            logger.warning("Expo push send attempt failed for user %s: %s", user_id, exc)

    if result is None:
        for delivery in deliveries:
            delivery.status = "failed"
            delivery.error_message = last_error or "Unknown Expo push error"
        send_operational_alert(
            "push.send.failed",
            context={"delivery_count": len(deliveries)},
        )
        return

    tickets = result.get("data", []) if isinstance(result, dict) else []
    rejected = 0
    for index, delivery in enumerate(deliveries):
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
            _deactivate_invalid_token(tokens[index], error_code)
    if rejected:
        send_operational_alert(
            "push.ticket.rejected",
            context={"delivery_count": len(deliveries), "failed_count": rejected},
        )


def _refresh_managed_receipt_recipients(db: Session, recipient_ids: set[int]) -> None:
    for recipient_id in sorted(recipient_ids):
        recipient = db.get(ManagedPushRecipient, recipient_id, with_for_update=True)
        if recipient is not None:
            refresh_managed_push_recipient(db, recipient)


def sync_push_receipts(db: Session, *, limit: int = 300, managed_only: bool = False) -> dict:
    now = utc_now()
    expiring = db.scalars(select(PushDelivery).where(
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
            select(PushToken).where(PushToken.id.in_([item.push_token_id for item in deliveries if item.push_token_id]))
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
