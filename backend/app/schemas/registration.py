from datetime import datetime

from pydantic import BaseModel, Field, PositiveInt


class MajorOptionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    sort_order: int | None = Field(default=None, ge=0, le=10000)


class MajorOptionUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    sort_order: int | None = Field(default=None, ge=0, le=10000)
    is_active: bool


class MajorOrderUpdate(BaseModel):
    major_ids: list[PositiveInt]


class PrivacyPolicyUpdate(BaseModel):
    version: str = Field(min_length=1, max_length=50)
    effective_at: datetime
