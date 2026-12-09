from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.audit import log_admin_action
from app.deps import get_current_user, get_db, require_admin
from app.errors import AppException
from app.media_service import media_access_reference
from app.models.faq import FAQ, FAQAttachment
from app.models.media import MediaAsset
from app.models.user import User
from app.response import success_response
from app.schemas.faq import FAQCreate, FAQReorder, FAQUpdate

router = APIRouter()


def _lock_faq_order(db: Session) -> None:
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext('aisw-faq-order-mutations'))"))


def _faq_payload(db: Session, faq: FAQ) -> dict:
    attachments = db.execute(
        select(FAQAttachment, MediaAsset)
        .join(MediaAsset, MediaAsset.id == FAQAttachment.media_id)
        .where(
            FAQAttachment.faq_id == faq.id,
            MediaAsset.status == "ready",
            MediaAsset.is_private.is_(False),
        )
        .order_by(FAQAttachment.sort_order.asc(), FAQAttachment.id.asc())
    ).all()
    return {
        "id": faq.id,
        "question": faq.question,
        "answer": faq.answer,
        "category": faq.category,
        "sort_order": faq.sort_order,
        "is_active": faq.is_active,
        "attachments": [
            {
                "id": media.id,
                "original_filename": media.original_filename,
                "content_type": media.content_type,
                "file_size": media.file_size,
                "url": media_access_reference(media.id),
                "is_private": media.is_private,
                "status": media.status,
                "created_at": media.created_at,
            }
            for _, media in attachments
        ],
        "created_at": faq.created_at,
        "updated_at": faq.updated_at,
    }


@router.get("")
def get_faqs(
    category: str | None = None,
    include_inactive: bool = Query(False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    filters = []
    if category:
        filters.append(FAQ.category == category)
    if include_inactive:
        require_admin(user)
    else:
        filters.append(FAQ.is_active.is_(True))

    faqs = db.scalars(select(FAQ).where(*filters).order_by(FAQ.sort_order.asc(), FAQ.id.asc())).all()
    return success_response([_faq_payload(db, faq) for faq in faqs])


@router.post("")
def create_faq(payload: FAQCreate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    _lock_faq_order(db)
    values = payload.model_dump()
    if "sort_order" not in payload.model_fields_set:
        last_order = db.scalar(select(func.max(FAQ.sort_order)))
        # IDs break ties if a legacy rank is already the largest PostgreSQL integer.
        values["sort_order"] = 0 if last_order is None else min(last_order + 1, 2_147_483_647)
    faq = FAQ(**values)
    db.add(faq)
    db.flush()
    log_admin_action(db, actor_id=admin.id, action="faq.create", target_type="faq", target_id=faq.id)
    db.commit()
    db.refresh(faq)
    return success_response(_faq_payload(db, faq))


@router.put("/reorder")
def reorder_faqs(
    payload: FAQReorder,
    db: Annotated[Session, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
):
    _lock_faq_order(db)
    current_faqs = db.scalars(select(FAQ).order_by(FAQ.sort_order.asc(), FAQ.id.asc())).all()
    faqs_by_id = {faq.id: faq for faq in current_faqs}
    current_ids = list(faqs_by_id)
    if faqs_by_id.keys() != set(payload.faq_ids) or (
        payload.faq_ids != current_ids and payload.expected_faq_ids != current_ids
    ):
        raise AppException(
            status_code=409,
            message="The FAQ list has changed. Reload it before changing the order.",
            code="FAQ_ORDER_CONFLICT",
        )

    ordered_faqs = [faqs_by_id[faq_id] for faq_id in payload.faq_ids]
    if any(faq.sort_order != index for index, faq in enumerate(ordered_faqs)):
        for index, faq in enumerate(ordered_faqs):
            faq.sort_order = index
        log_admin_action(
            db,
            actor_id=admin.id,
            action="faq.reorder",
            target_type="faq",
            details={"faq_ids": payload.faq_ids},
        )
    db.commit()
    return success_response({"faq_ids": payload.faq_ids})


@router.put("/{faq_id}")
def update_faq(faq_id: int, payload: FAQUpdate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    values = payload.model_dump()
    if "sort_order" in payload.model_fields_set:
        _lock_faq_order(db)
    else:
        del values["sort_order"]
    if "category" not in payload.model_fields_set:
        del values["category"]
    faq = db.get(FAQ, faq_id)
    if faq is None:
        raise AppException(status_code=404, message="FAQ not found.", code="NOT_FOUND")

    for key, value in values.items():
        setattr(faq, key, value)
    log_admin_action(db, actor_id=admin.id, action="faq.update", target_type="faq", target_id=faq.id)
    db.commit()
    db.refresh(faq)
    return success_response(_faq_payload(db, faq))


@router.delete("/{faq_id}")
def delete_faq(faq_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    faq = db.get(FAQ, faq_id)
    if faq is None:
        raise AppException(status_code=404, message="FAQ not found.", code="NOT_FOUND")

    faq.is_active = False
    log_admin_action(db, actor_id=admin.id, action="faq.deactivate", target_type="faq", target_id=faq.id)
    db.commit()
    return success_response({"id": faq_id})
