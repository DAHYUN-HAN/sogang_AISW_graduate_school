"""Store managed native push policy, requested dispatches, and delivery linkage."""

import sqlalchemy as sa
from alembic import op

revision = "0037_managed_push"
down_revision = "0036_user_post_activity"
branch_labels = None
depends_on = None


def upgrade():
    policy = op.create_table(
        "managed_push_policies",
        sa.Column("event_type", sa.String(32), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("audience", sa.String(20), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.CheckConstraint("audience IN ('active_admins', 'selected_admins', 'author')", name="ck_managed_push_policy_audience"),
    )
    op.bulk_insert(
        policy,
        [
            {"event_type": "mutual_aid_intake", "enabled": True, "audience": "active_admins", "revision": 0},
            {"event_type": "suggestion_intake", "enabled": True, "audience": "active_admins", "revision": 0},
            {"event_type": "mutual_aid_result", "enabled": True, "audience": "author", "revision": 0},
            {"event_type": "suggestion_result", "enabled": True, "audience": "author", "revision": 0},
        ],
    )
    op.create_table(
        "managed_push_policy_targets",
        sa.Column("event_type", sa.String(32), sa.ForeignKey("managed_push_policies.event_type", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_table(
        "managed_push_dispatches",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("event_type", sa.String(32), nullable=False),
        sa.Column("post_id", sa.Integer(), sa.ForeignKey("posts.id", ondelete="CASCADE")),
        sa.Column("event_revision", sa.Integer(), nullable=False),
        sa.Column("policy_revision", sa.Integer()),
        sa.Column("audience", sa.String(20), nullable=False),
        sa.Column("title", sa.String(100), nullable=False),
        sa.Column("body", sa.String(500), nullable=False),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("request_id", sa.String(36)),
        sa.Column("request_hash", sa.String(64)),
        sa.Column("recipient_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("reason", sa.String(40)),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("event_type", "post_id", "event_revision", name="uq_managed_push_case_event"),
        sa.UniqueConstraint("created_by", "request_id", name="uq_managed_push_manual_request"),
        sa.CheckConstraint("status IN ('queued', 'sending', 'complete', 'skipped')", name="ck_managed_push_dispatch_status"),
    )
    op.create_index("ix_managed_push_dispatches_post_created", "managed_push_dispatches", ["post_id", "created_at"])
    op.create_index("ix_managed_push_dispatches_policy_pending", "managed_push_dispatches", ["event_type", "status", "policy_revision"])
    op.create_table(
        "managed_push_recipients",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("dispatch_id", sa.Integer(), sa.ForeignKey("managed_push_dispatches.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("notification_id", sa.Integer(), sa.ForeignKey("notifications.id", ondelete="SET NULL")),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("reason", sa.String(40)),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("dispatch_id", "user_id", name="uq_managed_push_dispatch_user"),
        sa.CheckConstraint("status IN ('queued', 'sending', 'sent', 'delivered', 'failed', 'unknown', 'skipped')", name="ck_managed_push_recipient_status"),
    )
    op.create_index("ix_managed_push_recipients_pending", "managed_push_recipients", ["status", "updated_at"])
    op.create_index("ix_managed_push_recipients_user", "managed_push_recipients", ["user_id"])
    with op.batch_alter_table("push_deliveries") as batch:
        batch.add_column(sa.Column("managed_push_recipient_id", sa.Integer()))
        batch.add_column(sa.Column("platform", sa.String(12)))
        batch.add_column(sa.Column("error_code", sa.String(40)))
        batch.create_foreign_key("fk_push_deliveries_managed_recipient", "managed_push_recipients", ["managed_push_recipient_id"], ["id"], ondelete="CASCADE")
        batch.create_unique_constraint("uq_managed_push_recipient_device", ["managed_push_recipient_id", "push_token_id"])
        batch.create_index("ix_push_deliveries_managed_recipient", ["managed_push_recipient_id"])
    for table in ("post_suggestions", "post_mutual_aid"):
        op.add_column(table, sa.Column("revision", sa.Integer(), server_default="0", nullable=False))


def downgrade():
    for table in ("post_mutual_aid", "post_suggestions"):
        with op.batch_alter_table(table) as batch:
            batch.drop_column("revision")
    with op.batch_alter_table("push_deliveries") as batch:
        batch.drop_index("ix_push_deliveries_managed_recipient")
        batch.drop_constraint("uq_managed_push_recipient_device", type_="unique")
        batch.drop_constraint("fk_push_deliveries_managed_recipient", type_="foreignkey")
        batch.drop_column("error_code")
        batch.drop_column("platform")
        batch.drop_column("managed_push_recipient_id")
    op.drop_table("managed_push_recipients")
    op.drop_table("managed_push_dispatches")
    op.drop_table("managed_push_policy_targets")
    op.drop_table("managed_push_policies")
