from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class EventCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    category: Literal["academic", "event", "other"]
    color: str | None = Field(default=None, max_length=20)
    start_at: datetime
    end_at: datetime | None = None
    notice_post_id: int | None = Field(default=None, strict=True, gt=0, le=2_147_483_647)

    @field_validator("title")
    @classmethod
    def validate_title(cls, title: str) -> str:
        if not title.strip():
            raise ValueError("Event title must not be blank.")
        return title


class EventUpdate(EventCreate):
    pass
