"""Use the standard middle dot in the combined registration major."""

from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

revision = "0048_major_middle_dot"
down_revision = "0047_retire_legacy_boards"
branch_labels = None
depends_on = None

_OLD = "데이터사이언스ㆍ인공지능"
_NEW = "데이터사이언스·인공지능"

major_options = sa.table(
    "major_options",
    sa.column("id", sa.Integer),
    sa.column("name", sa.String),
    sa.column("is_active", sa.Boolean),
    sa.column("updated_at", sa.DateTime),
)
users = sa.table("users", sa.column("major", sa.String))


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("SELECT pg_advisory_xact_lock(hashtext('aisw-registration-major-mutations'))")
        op.execute("LOCK TABLE major_options, users IN SHARE ROW EXCLUSIVE MODE")

    rows = bind.execute(sa.select(major_options).where(major_options.c.name.in_((_OLD, _NEW)))).all()
    options = {row.name: row for row in rows}
    old = options.get(_OLD)
    if old is not None:
        new = options.get(_NEW)
        if new is not None:
            bind.execute(sa.delete(major_options).where(major_options.c.id == new.id))
        bind.execute(
            sa.update(major_options).where(major_options.c.id == old.id).values(
                name=_NEW,
                is_active=old.is_active or (new is not None and new.is_active),
                updated_at=datetime.now(UTC).replace(tzinfo=None),
            )
        )
    bind.execute(sa.update(users).where(users.c.major == _OLD).values(major=_NEW))


def downgrade() -> None:
    # The old U+00B7 and converted profile values cannot be distinguished.
    # Restore any original values from the verified pre-upgrade backup.
    pass
