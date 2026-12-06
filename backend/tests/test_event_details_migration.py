from pathlib import Path

import sqlalchemy as sa
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory


def test_event_details_migration_preserves_the_event_and_its_notice() -> None:
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "alembic"))
    scripts = ScriptDirectory.from_config(config)
    migration = scripts.get_revision("0040_remove_event_details")
    assert migration.down_revision == "0039_android_fcm_push"

    metadata = sa.MetaData()
    posts = sa.Table("posts", metadata, sa.Column("id", sa.Integer(), primary_key=True))
    events = sa.Table(
        "events",
        metadata,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("location", sa.String(200)),
        sa.Column("notice_post_id", sa.ForeignKey("posts.id", ondelete="SET NULL"), index=True),
    )
    engine = sa.create_engine("sqlite://")
    with engine.begin() as connection:
        metadata.create_all(connection)
        connection.execute(posts.insert().values(id=42))
        connection.execute(
            events.insert().values(
                id=1, title="일정", description="이전 설명", location="이전 장소", notice_post_id=42
            )
        )
        with Operations.context(MigrationContext.configure(connection)):
            migration.module.upgrade()
            inspector = sa.inspect(connection)
            assert {column["name"] for column in inspector.get_columns("events")} == {
                "id", "title", "notice_post_id"
            }
            assert inspector.get_indexes("events")[0]["column_names"] == ["notice_post_id"]
            assert inspector.get_foreign_keys("events")[0]["referred_table"] == "posts"
            assert connection.execute(sa.select(events.c.id, events.c.title, events.c.notice_post_id)).one() == (
                1, "일정", 42
            )

            migration.module.downgrade()
            columns = {column["name"]: column for column in sa.inspect(connection).get_columns("events")}
            assert isinstance(columns["description"]["type"], sa.Text)
            assert columns["description"]["nullable"]
            assert columns["location"]["type"].length == 200
            assert columns["location"]["nullable"]
            assert connection.execute(sa.select(events.c.description, events.c.location)).one() == (None, None)
