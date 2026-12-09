"""Remove the unused lecture table and legacy push token snapshots."""

from alembic import op
import sqlalchemy as sa

revision = "0046_remove_unused_schema"
down_revision = "0045_push_snapshot_default"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if op.get_context().dialect.name == "postgresql":
        # Retain the lock through the drop so no row can appear after the check.
        op.execute("LOCK TABLE post_lecture_reviews IN ACCESS EXCLUSIVE MODE")
        op.execute("""
            DO $$ BEGIN
                IF EXISTS (SELECT 1 FROM post_lecture_reviews) THEN
                    RAISE EXCEPTION 'post_lecture_reviews is not empty; refusing to drop it.';
                END IF;
            END $$
        """)
    else:
        reviews = sa.table("post_lecture_reviews")
        if op.get_bind().scalar(sa.select(sa.literal(1)).select_from(reviews).limit(1)) is not None:
            raise RuntimeError("post_lecture_reviews is not empty; refusing to drop it.")

    op.drop_column("push_deliveries", "token_snapshot")
    op.drop_table("post_lecture_reviews")


def downgrade() -> None:
    op.create_table(
        "post_lecture_reviews",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("post_id", sa.Integer(), sa.ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("subject_name", sa.String(100), nullable=False),
        sa.Column("professor", sa.String(50), nullable=True),
        sa.Column("semester", sa.String(20), nullable=True),
        sa.Column("difficulty", sa.SmallInteger(), nullable=True),
        sa.Column("satisfaction", sa.SmallInteger(), nullable=True),
    )
    op.add_column(
        "push_deliveries", sa.Column("token_snapshot", sa.String(255), nullable=False, server_default=sa.text("''"))
    )
