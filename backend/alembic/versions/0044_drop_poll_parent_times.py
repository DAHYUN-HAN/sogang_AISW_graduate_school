"""Drop legacy poll-wide deadlines and closure times."""

from alembic import op
import sqlalchemy as sa

revision = "0044_drop_poll_parent_times"
down_revision = "0043_privacy_policy_body"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_column("post_polls", "ends_at")
    op.drop_column("post_polls", "closed_at")


def downgrade() -> None:
    op.add_column("post_polls", sa.Column("ends_at", sa.DateTime(), nullable=True))
    op.add_column("post_polls", sa.Column("closed_at", sa.DateTime(), nullable=True))
