"""Allow delivery writes without the legacy token snapshot before its removal."""

from alembic import op
import sqlalchemy as sa

revision = "0045_push_snapshot_default"
down_revision = "0044_drop_poll_parent_times"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("push_deliveries") as batch:
        batch.alter_column(
            "token_snapshot", existing_type=sa.String(255), existing_nullable=False, server_default=sa.text("''")
        )


def downgrade() -> None:
    with op.batch_alter_table("push_deliveries") as batch:
        batch.alter_column(
            "token_snapshot", existing_type=sa.String(255), existing_nullable=False, server_default=None
        )
