import importlib.util
from pathlib import Path
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text


def load(name):
    path = Path(__file__).resolve().parents[1] / "alembic/versions" / name
    assert path.exists(), "attendance migration is missing"
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


def test_attendance_migration_preserves_ids_votes_and_backfills_locks_and_closures():
    before = load("0033_notice_polls.py")
    after = load("0034_independent_attendance_polls.py")
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(text("PRAGMA foreign_keys=ON"))
        for table in ("posts", "users", "media_assets"):
            connection.execute(text(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY)"))
            connection.execute(text(f"INSERT INTO {table} (id) VALUES (1)"))
        with Operations.context(MigrationContext.configure(connection)):
            before.upgrade()
            connection.execute(text("INSERT INTO post_polls (id,post_id,revision,first_voted_at,closed_at,created_at,updated_at) VALUES (1,1,1,'2026-10-07 01:00:00','2026-10-07 02:00:00',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"))
            connection.execute(text("INSERT INTO poll_questions (id,poll_id,title,kind,allow_multiple,sort_order) VALUES (10,1,'legacy','text',0,0)"))
            connection.execute(text("INSERT INTO poll_options (id,question_id,label,sort_order) VALUES (20,10,'YES',0),(21,10,'NO',1)"))
            connection.execute(text("INSERT INTO poll_ballots (id,poll_id,user_id,created_at,updated_at) VALUES (30,1,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"))
            connection.execute(text("INSERT INTO poll_selections (id,ballot_id,option_id) VALUES (40,30,20)"))
            after.upgrade()
            row = connection.execute(text("SELECT id,first_voted_at,closed_at FROM poll_questions")).one()
            assert tuple(row) == (10, '2026-10-07 01:00:00', '2026-10-07 02:00:00')
            assert tuple(connection.execute(text("SELECT id,ballot_id,option_id FROM poll_selections")).one()) == (40,30,20)
            after.downgrade()
            assert "closed_at" not in {c["name"] for c in inspect(connection).get_columns("poll_questions")}
            assert connection.scalar(text("SELECT COUNT(*) FROM poll_selections")) == 1
    engine.dispose()


def test_drop_legacy_parent_timestamps_preserves_question_dates_and_votes():
    migration = load("0044_drop_poll_parent_times.py")
    assert migration.down_revision == "0043_privacy_policy_body"

    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(text("PRAGMA foreign_keys=ON"))
        for table in ("posts", "users", "media_assets"):
            connection.execute(text(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY)"))
            connection.execute(text(f"INSERT INTO {table} (id) VALUES (1)"))
        with Operations.context(MigrationContext.configure(connection)):
            load("0033_notice_polls.py").upgrade()
            connection.execute(text("""
                INSERT INTO post_polls (id, post_id, revision, ends_at, closed_at,
                                        first_voted_at, created_at, updated_at)
                VALUES (1, 1, 4, '2026-10-06 08:00:00', '2026-10-07 02:00:00',
                        '2026-10-07 01:00:00', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """))
            connection.execute(text("""
                INSERT INTO poll_questions (id, poll_id, title, kind, allow_multiple, sort_order)
                VALUES (10, 1, 'closed legacy card', 'text', 0, 0)
            """))
            load("0034_independent_attendance_polls.py").upgrade()
            load("0035_poll_question_deadline.py").upgrade()
            connection.execute(text("""
                INSERT INTO poll_questions (id, poll_id, title, kind, allow_multiple, sort_order, ends_at)
                VALUES (11, 1, 'newer open card', 'text', 0, 1, '2099-10-08 02:00:00')
            """))
            connection.execute(text("INSERT INTO poll_options (id,question_id,label,sort_order) VALUES (20,10,'YES',0)"))
            connection.execute(text("INSERT INTO poll_ballots (id,poll_id,user_id,created_at,updated_at) VALUES (30,1,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"))
            connection.execute(text("INSERT INTO poll_selections (id,ballot_id,option_id) VALUES (40,30,20)"))

            questions = text("SELECT id, ends_at, closed_at, first_voted_at FROM poll_questions ORDER BY id")
            expected_questions = [
                (10, None, "2026-10-07 02:00:00", "2026-10-07 01:00:00"),
                (11, "2099-10-08 02:00:00", None, None),
            ]
            migration.upgrade()
            columns = {column["name"] for column in inspect(connection).get_columns("post_polls")}
            assert columns == {"id", "post_id", "first_voted_at", "revision", "created_at", "updated_at"}
            assert connection.execute(text("SELECT id, post_id, revision, first_voted_at FROM post_polls")).one() == (
                1, 1, 4, "2026-10-07 01:00:00"
            )
            assert connection.execute(questions).all() == expected_questions
            assert connection.execute(text("SELECT id, ballot_id, option_id FROM poll_selections")).one() == (40, 30, 20)
            assert connection.execute(text("PRAGMA foreign_key_check")).all() == []

            migration.downgrade()
            restored = {column["name"]: column for column in inspect(connection).get_columns("post_polls")}
            assert restored["ends_at"]["nullable"] and restored["closed_at"]["nullable"]
            assert connection.execute(text("SELECT ends_at, closed_at FROM post_polls")).one() == (None, None)
            assert connection.execute(questions).all() == expected_questions
    engine.dispose()
