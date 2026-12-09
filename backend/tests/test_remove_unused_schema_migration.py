from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory

from app.database import Base
from app.models.notification import PushDelivery


@pytest.fixture
def database():
    metadata = sa.MetaData()
    posts = sa.Table("posts", metadata, sa.Column("id", sa.Integer, primary_key=True))
    tokens = sa.Table("push_tokens", metadata, sa.Column("id", sa.Integer, primary_key=True))
    sa.Table(
        "post_lecture_reviews",
        metadata,
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("post_id", sa.ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("subject_name", sa.String(100), nullable=False),
        sa.Column("professor", sa.String(50)),
        sa.Column("semester", sa.String(20)),
        sa.Column("difficulty", sa.SmallInteger),
        sa.Column("satisfaction", sa.SmallInteger),
    )
    deliveries = sa.Table(
        "push_deliveries",
        metadata,
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("push_token_id", sa.ForeignKey("push_tokens.id", ondelete="SET NULL")),
        sa.Column("token_snapshot", sa.String(255), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending", index=True),
        sa.Column("ticket_id", sa.String(255)),
        sa.CheckConstraint("status IN ('pending', 'sent')", name="ck_delivery_status"),
    )
    with sa.create_engine("sqlite://").begin() as connection:
        connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        metadata.create_all(connection)
        connection.execute(posts.insert().values(id=10))
        connection.execute(tokens.insert().values(id=20))
        connection.execute(deliveries.insert().values(
            id=30, push_token_id=20, token_snapshot="synthetic-old-token", status="sent", ticket_id="ticket"
        ))
        yield connection


def _revisions():
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "alembic"))
    scripts = ScriptDirectory.from_config(config)
    prep = scripts.get_revision("0045_push_snapshot_default")
    removal = scripts.get_revision("0046_remove_unused_schema")
    assert prep.down_revision == "0044_drop_poll_parent_times"
    assert removal.down_revision == prep.revision
    return prep.module, removal.module


def test_prepare_accepts_both_legacy_and_current_delivery_writes(database):
    prep, _ = _revisions()
    with Operations.context(MigrationContext.configure(database)):
        prep.upgrade()
        database.execute(sa.text("INSERT INTO push_deliveries (id, push_token_id) VALUES (31, 20)"))
        database.execute(sa.text("INSERT INTO push_deliveries (id, token_snapshot) VALUES (32, 'synthetic-new-legacy-token')"))
        assert database.execute(sa.text(
            "SELECT id, token_snapshot FROM push_deliveries ORDER BY id"
        )).all() == [(30, "synthetic-old-token"), (31, ""), (32, "synthetic-new-legacy-token")]


def test_final_removal_and_rollback_preserve_delivery_history_and_posts(database):
    prep, removal = _revisions()
    with Operations.context(MigrationContext.configure(database)):
        prep.upgrade()
        removal.upgrade()
        inspector = sa.inspect(database)
        assert not inspector.has_table("post_lecture_reviews")
        assert {column["name"] for column in inspector.get_columns("push_deliveries")} == {
            "id", "push_token_id", "status", "ticket_id",
        }
        assert inspector.get_indexes("push_deliveries")[0]["column_names"] == ["status"]
        assert inspector.get_foreign_keys("push_deliveries")[0]["options"] == {"ondelete": "SET NULL"}
        assert inspector.get_check_constraints("push_deliveries")[0]["name"] == "ck_delivery_status"
        assert database.execute(sa.text(
            "SELECT id, push_token_id, status, ticket_id FROM push_deliveries"
        )).one() == (30, 20, "sent", "ticket")
        assert database.scalar(sa.text("SELECT id FROM posts")) == 10

        removal.downgrade()
        inspector = sa.inspect(database)
        assert inspector.has_table("post_lecture_reviews")
        assert inspector.get_foreign_keys("post_lecture_reviews")[0]["options"] == {"ondelete": "CASCADE"}
        assert inspector.get_unique_constraints("post_lecture_reviews")[0]["column_names"] == ["post_id"]
        database.execute(sa.text("INSERT INTO push_deliveries (id, push_token_id) VALUES (31, 20)"))
        assert database.execute(sa.text(
            "SELECT id, token_snapshot FROM push_deliveries ORDER BY id"
        )).all() == [(30, ""), (31, "")]

        prep.downgrade()
        snapshot = next(column for column in sa.inspect(database).get_columns("push_deliveries")
                        if column["name"] == "token_snapshot")
        assert snapshot["default"] is None
        assert not snapshot["nullable"]


def test_populated_lecture_review_table_blocks_both_removals(database):
    prep, removal = _revisions()
    with Operations.context(MigrationContext.configure(database)):
        prep.upgrade()
        database.execute(sa.text(
            "INSERT INTO post_lecture_reviews (id, post_id, subject_name) VALUES (1, 10, 'Synthetic legacy subject')"
        ))
        with pytest.raises(RuntimeError, match="post_lecture_reviews"):
            removal.upgrade()

        assert database.scalar(sa.text("SELECT COUNT(*) FROM post_lecture_reviews")) == 1
        assert database.scalar(sa.text("SELECT token_snapshot FROM push_deliveries")) == "synthetic-old-token"


def test_runtime_models_omit_retired_schema():
    assert "post_lecture_reviews" not in Base.metadata.tables
    assert "token_snapshot" not in PushDelivery.__table__.c
