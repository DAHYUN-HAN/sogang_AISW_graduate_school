"""Store administrator-confirmed poll respondent roster links."""

from alembic import op
import sqlalchemy as sa

revision = "0041_poll_roster_links"
down_revision = "0040_remove_event_details"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "poll_roster_links",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("roster_member_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["roster_member_id"], ["student_roster.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
        sa.UniqueConstraint("roster_member_id", name="uq_poll_roster_links_roster_member_id"),
    )


def downgrade() -> None:
    op.drop_table("poll_roster_links")
