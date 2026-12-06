"""Remove the location and description fields from events."""

from alembic import op
import sqlalchemy as sa

revision = "0040_remove_event_details"
down_revision = "0039_android_fcm_push"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_column("events", "description")
    op.drop_column("events", "location")


def downgrade() -> None:
    op.add_column("events", sa.Column("description", sa.Text(), nullable=True))
    op.add_column("events", sa.Column("location", sa.String(200), nullable=True))
