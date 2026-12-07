from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, PositiveInt, StringConstraints, field_validator


class MajorOptionCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    sort_order: int | None = Field(default=None, ge=0, le=10000)


class MajorOptionUpdate(MajorOptionCreate):
    is_active: bool


class MajorOrderUpdate(BaseModel):
    major_ids: list[PositiveInt]


class MajorOptionReorder(BaseModel):
    major_ids: list[Annotated[int, Field(strict=True, gt=0)]]
    expected_major_ids: list[Annotated[int, Field(strict=True, gt=0)]]

    @field_validator("major_ids", "expected_major_ids")
    @classmethod
    def unique_ids(cls, major_ids: list[int]) -> list[int]:
        if len(major_ids) != len(set(major_ids)):
            raise ValueError("Major option IDs must be unique.")
        return major_ids


class PrivacyPolicyUpdate(BaseModel):
    version: str = Field(min_length=1, max_length=50)
    effective_at: datetime


class PrivacyPolicyPublish(BaseModel):
    body: str = Field(min_length=1, max_length=100_000)
    expected_version: str = Field(min_length=1, max_length=50)

    @field_validator("body", mode="before")
    @classmethod
    def normalize_body(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        if "\0" in value:
            raise ValueError("Policy text must not contain null bytes.")
        return value.removeprefix("\ufeff").replace("\r\n", "\n").replace("\r", "\n").strip()
