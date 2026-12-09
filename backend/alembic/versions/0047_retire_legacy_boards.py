"""Remove the retired boards and their posts after a verified backup."""

import re
from urllib.parse import unquote, urlsplit

import sqlalchemy as sa
from alembic import op

revision = "0047_retire_legacy_boards"
down_revision = "0046_remove_unused_schema"
branch_labels = None
depends_on = None

_RETIRED_SLUGS = (
    "council-activity", "community-major", "community-paper", "community-seminar", "community-job",
    "club-apply", "study-apply", "alumni-directory", "gsa-feedback", "gsa-roadmap-benefits",
)
_RETAINED_POST_REFERENCES = (
    ("events", "notice_post_id"),
    ("notifications", "post_id"),
    ("managed_push_dispatches", "post_id"),
    ("post_polls", "post_id"),
    ("post_suggestions", "post_id"),
    ("post_mutual_aid", "post_id"),
)
_LINK_PATH = re.compile(r"/(?:\([^/]+\)/)*(board|board/post|share/post)/([0-9]+)/?")
_APP_HOSTS = {"aisw-campus.com", "www.aisw-campus.com", "34.50.35.119"}

boards = sa.table(
    "boards",
    sa.column("id", sa.Integer),
    sa.column("slug", sa.String),
    sa.column("is_active", sa.Boolean),
    sa.column("read_permission", sa.String),
    sa.column("metadata", sa.JSON),
)
posts = sa.table(
    "posts",
    sa.column("id", sa.Integer),
    sa.column("board_id", sa.Integer),
    sa.column("metadata", sa.JSON),
)
comments = sa.table(
    "comments",
    sa.column("id", sa.Integer),
    sa.column("post_id", sa.Integer),
    sa.column("parent_id", sa.Integer),
)
banners = sa.table("banners", sa.column("cta_href", sa.String))


def _reject_reference(bind, table_name, column_name, ids) -> None:
    table = sa.table(table_name, sa.column(column_name, sa.Integer))
    if bind.scalar(sa.select(sa.literal(1)).where(table.c[column_name].in_(ids)).limit(1)) is not None:
        raise RuntimeError(f"Cannot retire boards referenced by {table_name}.{column_name}.")


def _id_key(value: object) -> str:
    return str(value).strip().lstrip("0") if type(value) in (int, str) else ""


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("SELECT pg_advisory_xact_lock(hashtext('aisw-board-navigation-mutations'))")
        # Keep writers out from the dependency checks through the final delete.
        op.execute(
            "LOCK TABLE boards, posts, comments, banners, dues_payments, events, notifications, "
            "managed_push_dispatches, post_polls, post_suggestions, post_mutual_aid "
            "IN SHARE ROW EXCLUSIVE MODE"
        )

    board_rows = bind.execute(sa.select(boards)).all()
    retired = [board for board in board_rows if board.slug in _RETIRED_SLUGS]
    if not retired:
        return
    if any(board.is_active and board.read_permission in ("guest", "user") for board in retired):
        raise RuntimeError("Cannot retire a member-visible board.")
    board_ids = {board.id for board in retired}
    board_keys = {str(board_id) for board_id in board_ids}
    target_posts = sa.select(posts.c.id).where(posts.c.board_id.in_(board_ids))
    post_keys = {str(post_id) for post_id in bind.scalars(target_posts)}

    _reject_reference(bind, "dues_payments", "once_board_id", board_ids)
    for table_name, column_name in _RETAINED_POST_REFERENCES:
        _reject_reference(bind, table_name, column_name, target_posts)

    for board in board_rows:
        if board.id not in board_ids and isinstance(board.metadata, dict):
            navigation = board.metadata.get("admin_navigation")
            if isinstance(navigation, dict) and _id_key(navigation.get("parent_board_id")) in board_keys:
                raise RuntimeError("Cannot retire a parent of a retained child board.")

    source_id = posts.c.metadata["activity_source_post_id"].as_string()
    surviving_sources = bind.scalars(
        sa.select(source_id).where(posts.c.board_id.not_in(board_ids), source_id.is_not(None))
    )
    if any(_id_key(source) in post_keys for source in surviving_sources):
        raise RuntimeError("Cannot retire posts referenced as activity sources by retained posts.")

    retired_comments = sa.select(comments.c.id).where(comments.c.post_id.in_(target_posts))
    if bind.scalar(sa.select(comments.c.id).where(
        comments.c.post_id.not_in(target_posts), comments.c.parent_id.in_(retired_comments)
    ).limit(1)) is not None:
        raise RuntimeError("Cannot retire parent comments with replies on retained posts.")

    for href in bind.scalars(sa.select(banners.c.cta_href).where(banners.c.cta_href.is_not(None))):
        try:
            link = urlsplit(href.strip())
            if (link.netloc and link.hostname not in _APP_HOSTS) or (link.scheme and not link.netloc):
                continue
        except ValueError:
            continue
        if match := _LINK_PATH.fullmatch(unquote(link.path)):
            keys = board_keys if match[1] == "board" else post_keys
            if _id_key(match[2]) in keys:
                raise RuntimeError("Cannot retire content linked from an existing banner.")

    # The post foreign keys remove its comments, attachments, likes and bookmarks.
    # Media assets, reports, operational logs and source ledgers are separate.
    bind.execute(sa.delete(posts).where(posts.c.board_id.in_(board_ids)))
    bind.execute(sa.delete(boards).where(boards.c.id.in_(board_ids)))


def downgrade() -> None:
    # Restore the deleted data only from the verified pre-upgrade backup.
    pass
