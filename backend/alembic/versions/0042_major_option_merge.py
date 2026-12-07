"""Merge equivalent registration major labels and compact their display order."""

import re
from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

revision = "0042_major_option_merge"
down_revision = "0041_poll_roster_links"
branch_labels = None
depends_on = None

_CANONICAL_MAJOR = "데이터사이언스ㆍ인공지능"
_MIDDLE_DOT = re.compile(r"\s*[·ㆍ・･]\s*")

major_options = sa.table(
    "major_options",
    sa.column("id", sa.Integer),
    sa.column("name", sa.String),
    sa.column("sort_order", sa.Integer),
    sa.column("is_active", sa.Boolean),
    sa.column("updated_at", sa.DateTime),
)


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("SELECT pg_advisory_xact_lock(hashtext('aisw-registration-major-mutations'))")
        op.execute("LOCK TABLE major_options IN SHARE ROW EXCLUSIVE MODE")

    options = bind.execute(
        sa.select(major_options).order_by(major_options.c.sort_order, major_options.c.id)
    ).all()
    equivalents = [
        option
        for option in options
        if _MIDDLE_DOT.sub("ㆍ", option.name.strip()) == _CANONICAL_MAJOR
    ]
    retired_ids = set()
    active_canonical_id = None
    if len(equivalents) > 1:
        canonical = min(
            equivalents,
            key=lambda option: (option.name != _CANONICAL_MAJOR, not option.is_active),
        )
        retired_ids = {option.id for option in equivalents if option.id != canonical.id}
        if any(option.is_active for option in equivalents):
            active_canonical_id = canonical.id
        bind.execute(sa.delete(major_options).where(major_options.c.id.in_(retired_ids)))

    now = datetime.now(UTC).replace(tzinfo=None)
    survivors = (option for option in options if option.id not in retired_ids)
    for position, option in enumerate(survivors, start=1):
        is_active = option.is_active or option.id == active_canonical_id
        if option.sort_order != position or option.is_active != is_active:
            bind.execute(
                sa.update(major_options)
                .where(major_options.c.id == option.id)
                .values(sort_order=position, is_active=is_active, updated_at=now)
            )


def downgrade() -> None:
    # Data-only cleanup. The original order and deleted option rows cannot be recovered.
    pass
