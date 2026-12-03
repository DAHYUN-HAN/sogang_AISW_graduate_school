from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

MIGRATION = Path(__file__).resolve().parents[1] / "alembic/versions/0039_android_fcm_push.py"


def test_android_fcm_migration_retains_legacy_delivery_and_references():
    spec = spec_from_file_location("android_fcm_push_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    migration = module_from_spec(spec)
    spec.loader.exec_module(migration)

    engine = sa.create_engine("sqlite:///:memory:")
    with engine.begin() as connection:
        migration.op = Operations(MigrationContext.configure(connection))
        connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        connection.exec_driver_sql("""
            CREATE TABLE push_tokens (
                id INTEGER PRIMARY KEY, token VARCHAR(255) NOT NULL, platform VARCHAR(30) NOT NULL
            )
        """)
        connection.exec_driver_sql(f"""
            CREATE TABLE managed_push_recipients (
                id INTEGER PRIMARY KEY, status VARCHAR(16) NOT NULL, reason VARCHAR(40),
                CONSTRAINT {migration.RECIPIENT_STATUS} CHECK ({migration.LEGACY_RECIPIENT})
            )
        """)
        connection.exec_driver_sql(f"""
            CREATE TABLE push_deliveries (
                id INTEGER PRIMARY KEY, status VARCHAR(20) NOT NULL, error_code VARCHAR(40), ticket_id VARCHAR(255),
                push_token_id INTEGER REFERENCES push_tokens(id) ON DELETE SET NULL,
                managed_push_recipient_id INTEGER REFERENCES managed_push_recipients(id) ON DELETE CASCADE,
                CONSTRAINT {migration.DELIVERY_STATUS} CHECK ({migration.LEGACY_DELIVERY})
            )
        """)
        connection.exec_driver_sql("INSERT INTO push_tokens VALUES (1, 'legacy', 'ios')")
        connection.exec_driver_sql("INSERT INTO managed_push_recipients VALUES (1, 'delivered', NULL)")
        connection.exec_driver_sql("INSERT INTO push_deliveries VALUES (1, 'delivered', NULL, 'old-ticket', 1, 1)")

        migration.upgrade()
        assert connection.exec_driver_sql(
            "SELECT provider, status, push_token_id, managed_push_recipient_id, ticket_id FROM push_deliveries"
        ).one() == ("expo", "delivered", 1, 1, "old-ticket")
        connection.exec_driver_sql("INSERT INTO push_tokens (id, token, platform, provider) VALUES (2, 'native', 'android', 'fcm')")
        connection.exec_driver_sql("INSERT INTO managed_push_recipients VALUES (2, 'accepted', NULL)")
        connection.exec_driver_sql("""
            INSERT INTO push_deliveries
                (id, status, push_token_id, managed_push_recipient_id, provider)
            VALUES (2, 'accepted', 2, 2, 'fcm')
        """)

        migration.downgrade()
        assert connection.exec_driver_sql("SELECT id FROM push_tokens").one() == (1,)
        assert connection.exec_driver_sql("SELECT status, reason FROM managed_push_recipients ORDER BY id").all() == [
            ("delivered", None), ("unknown", "receipt_unavailable"),
        ]
        assert connection.exec_driver_sql("""
            SELECT status, push_token_id, managed_push_recipient_id, ticket_id, error_code
            FROM push_deliveries ORDER BY id
        """).all() == [
            ("delivered", 1, 1, "old-ticket", None), ("failed", None, 2, None, "receipt_unavailable"),
        ]
        assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
