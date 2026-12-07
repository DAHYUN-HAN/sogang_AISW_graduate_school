import re
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app.audit import log_admin_action
from app.deps import get_current_user, get_db, require_admin
from app.errors import AppException
from app.models.registration import MajorOption, PrivacyPolicyVersion
from app.models.user import User
from app.registration_policy import lock_privacy_policy
from app.response import success_response
from app.schemas.registration import (
    MajorOptionCreate,
    MajorOptionReorder,
    MajorOptionUpdate,
    MajorOrderUpdate,
    PrivacyPolicyPublish,
    PrivacyPolicyUpdate,
)
from app.security import utc_now

router = APIRouter()


def _ordered_majors(db: Session) -> list[MajorOption]:
    return list(db.scalars(select(MajorOption).order_by(MajorOption.sort_order, MajorOption.id)))


def _lock_major_changes(db: Session) -> None:
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext('aisw-registration-major-mutations'))"))


def _set_major_ranks(majors: list[MajorOption]) -> bool:
    changed = False
    for rank, major in enumerate(majors, start=1):
        if major.sort_order != rank:
            major.sort_order = rank
            changed = True
    return changed


def _major_name_key(name: str) -> str:
    return re.sub(r"\s*[·ㆍ・･]\s*", "·", name.strip()).casefold()


def _ensure_distinct_major_name(majors: list[MajorOption], name: str, *, excluding_id: int | None = None) -> None:
    key = _major_name_key(name)
    if any(major.id != excluding_id and _major_name_key(major.name) == key for major in majors):
        raise AppException(status_code=409, message="Major option already exists.", code="CONFLICT")


def _major_payload(item: MajorOption) -> dict:
    return {
        "id": item.id,
        "name": item.name,
        "sort_order": item.sort_order,
        "is_active": item.is_active,
        "created_at": item.created_at,
        "updated_at": item.updated_at,
    }


def _policy_payload(item: PrivacyPolicyVersion) -> dict:
    return {
        "id": item.id,
        "version": item.version,
        "body": item.body,
        "body_sha256": item.body_sha256,
        "effective_at": item.effective_at,
        "is_active": item.is_active,
        "created_at": item.created_at,
        "updated_at": item.updated_at,
    }


def _active_policy(db: Session) -> PrivacyPolicyVersion:
    policy = db.scalar(
        select(PrivacyPolicyVersion)
        .where(PrivacyPolicyVersion.is_active.is_(True))
        .order_by(PrivacyPolicyVersion.effective_at.desc(), PrivacyPolicyVersion.id.desc())
        .limit(1)
    )
    if policy is None:
        raise AppException(status_code=503, message="Privacy policy is not configured.", code="SERVICE_UNAVAILABLE")
    return policy


@router.get("/options")
def get_registration_options(response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    majors = db.scalars(
        select(MajorOption)
        .where(MajorOption.is_active.is_(True))
        .order_by(MajorOption.sort_order.asc(), MajorOption.id.asc())
    ).all()
    return success_response(
        {
            "majors": [_major_payload(item) for item in majors],
            "privacy_policy": _policy_payload(_active_policy(db)),
        }
    )


@router.get("/privacy-policy/consented")
def get_consented_privacy_policy(
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
):
    response.headers["Cache-Control"] = "no-store"
    if user.privacy_policy_version is None:
        return success_response(None)
    consented = db.scalar(select(PrivacyPolicyVersion).where(PrivacyPolicyVersion.version == user.privacy_policy_version))
    return success_response(_policy_payload(consented) if consented is not None else None)


@router.get("/admin/majors")
def get_admin_majors(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return success_response([_major_payload(item) for item in _ordered_majors(db)])


@router.post("/admin/majors")
def create_major(payload: MajorOptionCreate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    _lock_major_changes(db)
    majors = _ordered_majors(db)
    _ensure_distinct_major_name(majors, payload.name)
    item = MajorOption(name=payload.name, is_active=True)
    if payload.sort_order is None:
        majors.append(item)
    else:
        majors.insert(max(payload.sort_order - 1, 0), item)
    _set_major_ranks(majors)
    db.add(item)
    db.flush()
    log_admin_action(
        db,
        actor_id=admin.id,
        action="registration.major.create",
        target_type="major_option",
        target_id=item.id,
        details={"name": item.name, "sort_order": item.sort_order},
    )
    db.commit()
    db.refresh(item)
    return success_response(_major_payload(item))


def _apply_major_order(
    db: Session, admin: User, majors_by_id: dict[int, MajorOption], major_ids: list[int]
) -> list[MajorOption]:
    before = {str(major.id): major.sort_order for major in majors_by_id.values()}
    ordered = [majors_by_id[major_id] for major_id in major_ids]
    if _set_major_ranks(ordered):
        log_admin_action(
            db,
            actor_id=admin.id,
            action="registration.major.reorder",
            target_type="major_option",
            details={"before": before, "after_ids": major_ids},
        )
        db.flush()
    return ordered


@router.put("/admin/majors/order")
def reorder_majors(
    payload: MajorOrderUpdate,
    db: Annotated[Session, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
):
    _lock_major_changes(db)
    majors_by_id = {major.id: major for major in _ordered_majors(db)}
    if len(payload.major_ids) != len(majors_by_id) or set(payload.major_ids) != majors_by_id.keys():
        raise AppException(status_code=409, message="The major option list has changed.", code="MAJOR_ORDER_CHANGED")

    ordered = _apply_major_order(db, admin, majors_by_id, payload.major_ids)
    data = [_major_payload(major) for major in ordered]
    db.commit()
    return success_response(data)


@router.put("/admin/majors/reorder")
def reorder_majors_checked(
    payload: MajorOptionReorder,
    db: Annotated[Session, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
):
    _lock_major_changes(db)
    majors_by_id = {major.id: major for major in _ordered_majors(db)}
    current_ids = list(majors_by_id)
    if majors_by_id.keys() != set(payload.major_ids) or (
        payload.major_ids != current_ids and payload.expected_major_ids != current_ids
    ):
        raise AppException(
            status_code=409,
            message="The major list has changed. Reload it before changing the order.",
            code="MAJOR_ORDER_CONFLICT",
        )

    _apply_major_order(db, admin, majors_by_id, payload.major_ids)
    db.commit()
    return success_response({"major_ids": payload.major_ids})


@router.put("/admin/majors/{major_id}")
def update_major(
    major_id: int,
    payload: MajorOptionUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    _lock_major_changes(db)
    majors = _ordered_majors(db)
    item = next((major for major in majors if major.id == major_id), None)
    if item is None:
        raise AppException(status_code=404, message="Major option not found.", code="NOT_FOUND")
    if payload.name != item.name:
        _ensure_distinct_major_name(majors, payload.name, excluding_id=major_id)
    if item.is_active and not payload.is_active and not any(major.is_active for major in majors if major is not item):
        raise AppException(
            status_code=400,
            message="At least one active major option is required.",
            code="MAJOR_OPTION_REQUIRED",
        )
    before = {"name": item.name, "sort_order": item.sort_order, "is_active": item.is_active}
    item.name = payload.name
    item.is_active = payload.is_active
    if payload.sort_order is not None:
        majors.remove(item)
        majors.insert(max(payload.sort_order - 1, 0), item)
    _set_major_ranks(majors)
    log_admin_action(
        db,
        actor_id=admin.id,
        action="registration.major.update",
        target_type="major_option",
        target_id=item.id,
        details={"before": before, "after": {"name": item.name, "sort_order": item.sort_order, "is_active": item.is_active}},
    )
    db.commit()
    db.refresh(item)
    return success_response(_major_payload(item))


@router.get("/admin/privacy-policy")
def get_admin_privacy_policy(response: Response, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    response.headers["Cache-Control"] = "no-store"
    return success_response(_policy_payload(_active_policy(db)))


@router.post("/admin/privacy-policy")
def publish_privacy_policy(
    payload: PrivacyPolicyPublish,
    db: Annotated[Session, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
):
    lock_privacy_policy(db)
    current = _active_policy(db)
    if current.body == payload.body:
        return success_response(_policy_payload(current))
    if payload.expected_version != current.version:
        raise AppException(
            status_code=409,
            message="Privacy policy version changed. Reload it before publishing.",
            code="PRIVACY_POLICY_VERSION_MISMATCH",
        )

    now = utc_now()
    current.is_active = False
    current.updated_at = now
    db.flush()
    published = PrivacyPolicyVersion(
        version=f"{now:%Y-%m-%d}.{uuid4().hex}",
        body=payload.body,
        effective_at=now,
        is_active=True,
        created_by=admin.id,
        created_at=now,
        updated_at=now,
    )
    db.add(published)
    db.flush()
    log_admin_action(
        db,
        actor_id=admin.id,
        action="registration.privacy_policy.activate",
        target_type="privacy_policy_version",
        target_id=published.id,
        details={"before": current.version, "after": published.version, "effective_at": now.isoformat()},
    )
    db.commit()
    db.refresh(published)
    return success_response(_policy_payload(published))


@router.put("/admin/privacy-policy")
def update_privacy_policy(
    payload: PrivacyPolicyUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    lock_privacy_policy(db)
    version = payload.version.strip()
    current = db.scalar(select(PrivacyPolicyVersion).where(PrivacyPolicyVersion.is_active.is_(True)).limit(1))
    target = db.scalar(select(PrivacyPolicyVersion).where(PrivacyPolicyVersion.version == version))
    if any(policy is not None and policy.body is not None for policy in (current, target)):
        raise AppException(
            status_code=409,
            message="Upload and publish the privacy policy text to apply a new version.",
            code="PRIVACY_POLICY_UPLOAD_REQUIRED",
        )

    db.execute(
        update(PrivacyPolicyVersion)
        .where(PrivacyPolicyVersion.is_active.is_(True))
        .values(is_active=False, updated_at=utc_now())
    )
    db.flush()
    if target is None:
        target = PrivacyPolicyVersion(
            version=version,
            effective_at=payload.effective_at,
            is_active=True,
            created_by=admin.id,
        )
        db.add(target)
    else:
        target.effective_at = payload.effective_at
        target.is_active = True
        target.updated_at = utc_now()
    db.flush()
    log_admin_action(
        db,
        actor_id=admin.id,
        action="registration.privacy_policy.activate",
        target_type="privacy_policy_version",
        target_id=target.id,
        details={"before": current.version if current else None, "after": version, "effective_at": payload.effective_at.isoformat()},
    )
    db.commit()
    db.refresh(target)
    return success_response(_policy_payload(target))
