from typing import Annotated

from pydantic import BaseModel, Field, field_validator


class FAQCreate(BaseModel):
    question: str
    answer: str
    category: str | None = None
    sort_order: int = 0
    is_active: bool = True


class FAQUpdate(FAQCreate):
    pass


class FAQReorder(BaseModel):
    faq_ids: list[Annotated[int, Field(strict=True, gt=0)]]
    expected_faq_ids: list[Annotated[int, Field(strict=True, gt=0)]]

    @field_validator("faq_ids", "expected_faq_ids")
    @classmethod
    def unique_ids(cls, faq_ids: list[int]) -> list[int]:
        if len(faq_ids) != len(set(faq_ids)):
            raise ValueError("FAQ IDs must be unique.")
        return faq_ids
