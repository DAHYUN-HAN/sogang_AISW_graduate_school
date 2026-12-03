"""Allow app push intake policies to target specifically designated active members."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

revision = "0038_selected_push_members"
down_revision = "0037_managed_push"
branch_labels = None
depends_on = None

AUDIENCE_CONSTRAINT = "ck_managed_push_policy_audience"
LEGACY_AUDIENCE_CHECK = "audience IN ('active_admins', 'selected_admins', 'author')"
MEMBER_AUDIENCE_CHECK = "audience IN ('active_admins', 'selected_admins', 'selected_members', 'author')"


def _replace_audience_check(condition: str) -> None:
    connection = op.get_bind()
    targets = sa.table("managed_push_policy_targets", sa.column("event_type"), sa.column("user_id"))
    # SQLite's batch rebuild can cascade policy-target deletions when foreign keys are enabled.
    saved_targets = [dict(row) for row in connection.execute(sa.select(targets)).mappings()] if connection.dialect.name == "sqlite" else []
    with op.batch_alter_table("managed_push_policies") as batch:
        batch.drop_constraint(AUDIENCE_CONSTRAINT, type_="check")
        batch.create_check_constraint(AUDIENCE_CONSTRAINT, condition)
    if saved_targets:
        connection.execute(sqlite_insert(targets).values(saved_targets).on_conflict_do_nothing())


def upgrade():
    _replace_audience_check(MEMBER_AUDIENCE_CHECK)


def downgrade():
    # Take the policy row lock before updating its queue, matching the worker's lock order.
    op.execute("""
        UPDATE managed_push_policies
        SET enabled = false, revision = revision + 1
        WHERE audience = 'selected_members'
    """)
    # Hold back every unclaimed member delivery, including recipients of a dispatch in flight.
    op.execute("""
        UPDATE managed_push_recipients
        SET status = 'skipped', reason = 'policy_changed'
        WHERE status = 'queued'
          AND dispatch_id IN (
              SELECT id FROM managed_push_dispatches
              WHERE audience = 'selected_members' AND status IN ('queued', 'sending')
          )
    """)
    op.execute("""
        UPDATE managed_push_dispatches
        SET status = CASE WHEN EXISTS (
                SELECT 1 FROM managed_push_recipients AS recipient
                WHERE recipient.dispatch_id = managed_push_dispatches.id AND recipient.status <> 'skipped'
            ) THEN 'complete' ELSE 'skipped' END,
            reason = CASE WHEN EXISTS (
                SELECT 1 FROM managed_push_recipients AS recipient
                WHERE recipient.dispatch_id = managed_push_dispatches.id AND recipient.status <> 'skipped'
            ) THEN NULL ELSE 'policy_changed' END
        WHERE audience = 'selected_members' AND status IN ('queued', 'sending')
          AND NOT EXISTS (
              SELECT 1 FROM managed_push_recipients AS recipient
              WHERE recipient.dispatch_id = managed_push_dispatches.id AND recipient.status IN ('queued', 'sending')
          )
    """)
    op.execute("""
        DELETE FROM managed_push_policy_targets
        WHERE event_type IN (
            SELECT event_type FROM managed_push_policies WHERE audience = 'selected_members'
        )
    """)
    op.execute("""
        UPDATE managed_push_policies
        SET audience = 'active_admins'
        WHERE audience = 'selected_members'
    """)
    _replace_audience_check(LEGACY_AUDIENCE_CHECK)
