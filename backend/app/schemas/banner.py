from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator


MAX_BANNER_SORT_ORDER = 2_147_483_647
BannerSortOrder = Annotated[int, Field(ge=-2_147_483_648, le=MAX_BANNER_SORT_ORDER)]
BannerId = Annotated[int, Field(strict=True, gt=0)]


class BannerCreate(BaseModel):
    placement: Literal["home"] = "home"
    title: str | None = Field(default=None, max_length=120)
    subtitle: str | None = None
    badge_text: str | None = Field(default=None, max_length=80)
    cta_label: str | None = Field(default=None, max_length=50)
    cta_href: str | None = Field(default=None, max_length=255)
    image_url: str | None = Field(default=None, max_length=500)
    image_urls: dict[str, str] | None = None
    theme: Literal["none", "blue", "navy", "cyan", "purple"] = "blue"
    sort_order: BannerSortOrder = Field(default=0, description="Omit to append after the existing home banners.")
    is_active: bool = True
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    deadline_at: datetime | None = None


class BannerUpdate(BaseModel):
    placement: Literal["home"] | None = None
    title: str | None = Field(default=None, max_length=120)
    subtitle: str | None = None
    badge_text: str | None = Field(default=None, max_length=80)
    cta_label: str | None = Field(default=None, max_length=50)
    cta_href: str | None = Field(default=None, max_length=255)
    image_url: str | None = Field(default=None, max_length=500)
    image_urls: dict[str, str] | None = None
    theme: Literal["none", "blue", "navy", "cyan", "purple"] | None = None
    sort_order: BannerSortOrder | None = None
    is_active: bool | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    deadline_at: datetime | None = None

    @field_validator("sort_order")
    @classmethod
    def validate_sort_order(cls, value: int | None) -> int:
        if value is None:
            raise ValueError("sort_order cannot be null")
        return value


class BannerReorder(BaseModel):
    banner_ids: list[BannerId]
    expected_banner_ids: list[BannerId]

    @field_validator("banner_ids", "expected_banner_ids")
    @classmethod
    def validate_unique_ids(cls, ids: list[int]) -> list[int]:
        if len(ids) != len(set(ids)):
            raise ValueError("Banner IDs must be unique.")
        return ids
