"""Add the direct Android FCM provider and its acceptance status."""

import sqlalchemy as sa
from alembic import op

revision = "0039_android_fcm_push"
down_revision = "0038_selected_push_members"
branch_labels = None
depends_on = None

PROVIDERS = "provider IN ('expo', 'fcm')"
FCM_ANDROID = "provider <> 'fcm' OR platform = 'android'"
DELIVERY_STATUS = "ck_push_deliveries_status"
RECIPIENT_STATUS = "ck_managed_push_recipient_status"
LEGACY_DELIVERY = "status IN ('pending', 'sent', 'delivered', 'failed')"
LEGACY_RECIPIENT = "status IN ('queued', 'sending', 'sent', 'delivered', 'failed', 'unknown', 'skipped')"


def _detach_sqlite_deliveries():
    connection = op.get_bind()
    if connection.dialect.name != "sqlite" or not connection.exec_driver_sql("PRAGMA foreign_keys").scalar():
        return []
    # Keep links while SQLite reconstructs both referenced tables.
    linked = "push_token_id IS NOT NULL OR managed_push_recipient_id IS NOT NULL"
    saved = connection.execute(sa.text(
        f"SELECT id, push_token_id, managed_push_recipient_id FROM push_deliveries WHERE {linked}"
    )).mappings().all()
    connection.execute(sa.text(
        f"UPDATE push_deliveries SET push_token_id = NULL, managed_push_recipient_id = NULL WHERE {linked}"
    ))
    return saved


def _restore_sqlite_deliveries(saved):
    if saved:
        op.get_bind().execute(sa.text("""
            UPDATE push_deliveries SET push_token_id = :push_token_id,
                managed_push_recipient_id = :managed_push_recipient_id WHERE id = :id
        """), saved)


def _provider_column():
    return sa.Column("provider", sa.String(8), server_default="expo", nullable=False)


def upgrade():
    saved = _detach_sqlite_deliveries()
    with op.batch_alter_table("push_tokens") as batch:
        batch.add_column(_provider_column())
        batch.alter_column("token", existing_type=sa.String(255), type_=sa.String(512), existing_nullable=False)
        batch.create_check_constraint("ck_push_tokens_provider", PROVIDERS)
        batch.create_check_constraint("ck_push_tokens_fcm_android", FCM_ANDROID)
    with op.batch_alter_table("managed_push_recipients") as batch:
        batch.drop_constraint(RECIPIENT_STATUS, type_="check")
        batch.create_check_constraint(RECIPIENT_STATUS, LEGACY_RECIPIENT.replace("'delivered'", "'accepted', 'delivered'"))
    with op.batch_alter_table("push_deliveries") as batch:
        batch.add_column(_provider_column())
        batch.drop_constraint(DELIVERY_STATUS, type_="check")
        batch.create_check_constraint(DELIVERY_STATUS, LEGACY_DELIVERY.replace("'delivered'", "'accepted', 'delivered'"))
        batch.create_check_constraint("ck_push_deliveries_provider", PROVIDERS)
    _restore_sqlite_deliveries(saved)


def downgrade():
    # Keep the delivery history and avoid reviving in-flight native sends through Expo.
    op.execute("""
        UPDATE managed_push_recipients
        SET status = 'unknown', reason = 'receipt_unavailable'
        WHERE status = 'accepted' OR (
            status IN ('sending', 'sent') AND id IN (
                SELECT managed_push_recipient_id FROM push_deliveries
                WHERE provider = 'fcm' AND status IN ('pending', 'sent')
            )
        )
    """)
    op.execute("""
        UPDATE push_deliveries
        SET status = 'failed', error_code = 'receipt_unavailable', ticket_id = NULL
        WHERE provider = 'fcm' AND status IN ('pending', 'sent', 'accepted')
    """)
    op.execute("""
        UPDATE push_deliveries
        SET push_token_id = NULL
        WHERE push_token_id IN (SELECT id FROM push_tokens WHERE provider = 'fcm')
    """)
    op.execute("DELETE FROM push_tokens WHERE provider = 'fcm'")
    saved = _detach_sqlite_deliveries()
    with op.batch_alter_table("push_deliveries") as batch:
        batch.drop_constraint("ck_push_deliveries_provider", type_="check")
        batch.drop_constraint(DELIVERY_STATUS, type_="check")
        batch.create_check_constraint(DELIVERY_STATUS, LEGACY_DELIVERY)
        batch.drop_column("provider")
    with op.batch_alter_table("managed_push_recipients") as batch:
        batch.drop_constraint(RECIPIENT_STATUS, type_="check")
        batch.create_check_constraint(RECIPIENT_STATUS, LEGACY_RECIPIENT)
    with op.batch_alter_table("push_tokens") as batch:
        batch.drop_constraint("ck_push_tokens_fcm_android", type_="check")
        batch.drop_constraint("ck_push_tokens_provider", type_="check")
        batch.alter_column("token", existing_type=sa.String(512), type_=sa.String(255), existing_nullable=False)
        batch.drop_column("provider")
    _restore_sqlite_deliveries(saved)
