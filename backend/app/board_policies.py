from sqlalchemy import func, literal
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session
from sqlalchemy.sql import ColumnElement

from app.models.board import Board

ANONYMOUS_BOARD_SLUGS = frozenset({"lecture-reviews"})
RESOURCE_CATEGORY_LABELS = {
    "lecture-reviews": "강의후기",
    "exam-archive": "시험족보",
    "comprehensive-exam": "종합시험",
    "graduation-thesis": "졸업논문",
}


def canonical_post_category(board: Board, submitted_category: str | None) -> str | None:
    if board.board_type == "album":
        return None
    if board.category == "resources" and board.board_type == "resource":
        return RESOURCE_CATEGORY_LABELS.get(board.slug, board.name)
    return submitted_category


def hides_author_identity(board: Board) -> bool:
    return board.slug in ANONYMOUS_BOARD_SLUGS


def admin_board_visibility_filter(db: Session) -> ColumnElement[bool]:
    """Exclude explicit JSON true from administrator content collections."""
    if db.get_bind().dialect.name == "sqlite":
        # JSON extraction coerces true to 1 in SQLite; the JSON type preserves the distinction.
        return func.json_type(Board.metadata_json, "$.admin_hidden").is_distinct_from("true")
    return Board.metadata_json["admin_hidden"].is_distinct_from(literal(True, type_=JSONB))
