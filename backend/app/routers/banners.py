import re
from urllib.parse import unquote, urlsplit

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.config import settings
from app.deps import get_current_user, get_db, require_admin
from app.errors import AppException
from app.models.banner import Banner
from app.models.user import User
from app.post_access import lock_selectable_notice_post
from app.response import success_response
from app.schemas.banner import MAX_BANNER_SORT_ORDER, BannerCreate, BannerReorder, BannerUpdate
from app.security import utc_now
from app.audit import log_admin_action

router = APIRouter()
POST_HREF = re.compile(r"/(?:(?:\(tabs\)/)?board|share)/post/([0-9]+)/?")


def _lock_banner_mutations(db: Session) -> None:
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext('aisw-banner-mutations'))"))


def _ordered_banners_for_update(db: Session, placement: str) -> list[Banner]:
    return list(db.scalars(
        select(Banner)
        .where(Banner.placement == placement)
        .order_by(Banner.sort_order, Banner.id)
        .with_for_update()
    ))


def _assign_dense_ranks(ordered: list[Banner]) -> bool:
    now = utc_now()
    changed = False
    for rank, banner in enumerate(ordered, start=1):
        if banner.sort_order != rank:
            banner.sort_order = rank
            banner.updated_at = now
            changed = True
    return changed


def _append_banner_rank(db: Session, placement: str) -> int:
    last_rank = db.scalar(select(func.max(Banner.sort_order)).where(Banner.placement == placement))
    if last_rank == MAX_BANNER_SORT_ORDER:
        ordered = _ordered_banners_for_update(db, placement)
        _assign_dense_ranks(ordered)
        return len(ordered) + 1
    return max(last_rank or 0, 0) + 1


def _has_banner_image(image_url: str | None, image_urls: dict | None) -> bool:
    if isinstance(image_url, str) and image_url.strip():
        return True
    return isinstance(image_urls, dict) and any(
        isinstance(value, str) and value.strip() for value in image_urls.values()
    )


def _require_banner_image(image_url: str | None, image_urls: dict | None) -> None:
    if not _has_banner_image(image_url, image_urls):
        raise AppException(
            status_code=422,
            message="홈 배너 이미지를 하나 이상 등록해주세요.",
            code="BANNER_IMAGE_REQUIRED",
        )


def _validate_banner_notice_href(db: Session, href: str | None) -> None:
    try:
        target = urlsplit((href or "").strip())
    except ValueError:
        return
    if target.netloc:
        app_host = urlsplit(settings.public_api_url or "").hostname
        target_host = target.hostname
        if not app_host or not target_host or target_host.removeprefix("www.") != app_host.removeprefix("www."):
            return
    elif target.scheme:
        return
    match = POST_HREF.fullmatch(unquote(target.path))
    if not match:
        return
    post_id = int(match[1])
    if not 0 < post_id <= 2_147_483_647 or lock_selectable_notice_post(db, post_id) is None:
        raise AppException(
            status_code=422,
            message="Select a published notice that members can read.",
            code="INVALID_BANNER_NOTICE",
        )


def _banner_payload(banner: Banner) -> dict:
    return {
        "id": banner.id,
        "placement": banner.placement,
        "title": banner.title,
        "subtitle": banner.subtitle,
        "badge_text": banner.badge_text,
        "cta_label": banner.cta_label,
        "cta_href": banner.cta_href,
        "image_url": banner.image_url,
        "image_urls": banner.image_urls,
        "theme": banner.theme,
        "sort_order": banner.sort_order,
        "is_active": banner.is_active,
        "starts_at": banner.starts_at,
        "ends_at": banner.ends_at,
        "deadline_at": banner.deadline_at,
        "created_by": banner.created_by,
        "created_at": banner.created_at,
        "updated_at": banner.updated_at,
    }


@router.get("")
def get_banners(
    placement: str = Query("home", pattern="^home$"),
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if include_inactive and current_user.role != "admin":
        raise AppException(status_code=403, message="Admin access required.", code="FORBIDDEN")

    now = utc_now()
    filters = [Banner.placement == placement]
    if not include_inactive:
        filters.extend(
            [
                Banner.is_active.is_(True),
                (Banner.starts_at.is_(None) | (Banner.starts_at <= now)),
                (Banner.ends_at.is_(None) | (Banner.ends_at >= now)),
            ]
        )

    banners = db.scalars(select(Banner).where(*filters).order_by(Banner.sort_order.asc(), Banner.id.asc())).all()
    if not include_inactive:
        banners = [banner for banner in banners if _has_banner_image(banner.image_url, banner.image_urls)]
    return success_response([_banner_payload(banner) for banner in banners])


@router.post("")
def create_banner(payload: BannerCreate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    values = payload.model_dump()
    _require_banner_image(values.get("image_url"), values.get("image_urls"))
    _lock_banner_mutations(db)
    _validate_banner_notice_href(db, payload.cta_href)
    if "sort_order" not in payload.model_fields_set:
        values["sort_order"] = _append_banner_rank(db, payload.placement)
    banner = Banner(**values, created_by=admin.id)
    db.add(banner)
    db.flush()
    log_admin_action(db, actor_id=admin.id, action="banner.create", target_type="banner", target_id=banner.id)
    db.commit()
    db.refresh(banner)
    return success_response(_banner_payload(banner))


@router.put("/reorder")
def reorder_banners(payload: BannerReorder, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    _lock_banner_mutations(db)
    banners = _ordered_banners_for_update(db, "home")
    by_id = {banner.id: banner for banner in banners}
    current_ids = list(by_id)
    if by_id.keys() != set(payload.banner_ids) or (
        payload.banner_ids != current_ids and payload.expected_banner_ids != current_ids
    ):
        raise AppException(
            status_code=409,
            message="The banner list has changed. Reload it before changing the order.",
            code="BANNER_ORDER_CONFLICT",
        )

    ordered = [by_id[banner_id] for banner_id in payload.banner_ids]
    before = {str(banner.id): banner.sort_order for banner in banners}
    if _assign_dense_ranks(ordered):
        log_admin_action(
            db,
            actor_id=admin.id,
            action="banner.reorder",
            target_type="banner",
            details={"before": before, "after_ids": payload.banner_ids},
        )
        db.flush()
    result = [_banner_payload(banner) for banner in ordered]
    db.commit()
    return success_response(result)


@router.put("/{banner_id}")
def update_banner(
    banner_id: int,
    payload: BannerUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    _lock_banner_mutations(db)
    banner = db.get(Banner, banner_id)
    if banner is None:
        raise AppException(status_code=404, message="Banner not found.", code="NOT_FOUND")

    updates = payload.model_dump(exclude_unset=True)
    _require_banner_image(
        updates.get("image_url", banner.image_url),
        updates.get("image_urls", banner.image_urls),
    )
    if "cta_href" in updates and (updates["cta_href"] or "").strip() != (banner.cta_href or "").strip():
        _validate_banner_notice_href(db, updates["cta_href"])
    for key, value in updates.items():
        setattr(banner, key, value)
    banner.updated_at = utc_now()
    log_admin_action(db, actor_id=admin.id, action="banner.update", target_type="banner", target_id=banner.id)
    db.commit()
    db.refresh(banner)
    return success_response(_banner_payload(banner))


@router.delete("/{banner_id}")
def delete_banner(
    banner_id: int,
    permanent: bool = False,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    _lock_banner_mutations(db)
    banner = db.get(Banner, banner_id)
    if banner is None:
        raise AppException(status_code=404, message="Banner not found.", code="NOT_FOUND")

    if permanent:
        db.delete(banner)
        log_admin_action(db, actor_id=admin.id, action="banner.delete", target_type="banner", target_id=banner_id)
        db.commit()
        return success_response({"id": banner_id, "deleted": True})

    banner.is_active = False
    banner.updated_at = utc_now()
    log_admin_action(db, actor_id=admin.id, action="banner.deactivate", target_type="banner", target_id=banner.id)
    db.commit()
    return success_response({"id": banner_id, "is_active": False})
