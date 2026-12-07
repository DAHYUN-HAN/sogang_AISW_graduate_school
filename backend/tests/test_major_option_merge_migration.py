from datetime import UTC, datetime
from pathlib import Path

import sqlalchemy as sa
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory


def test_major_option_merge_consolidates_spelling_variants_and_preserves_history() -> None:
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "alembic"))
    scripts = ScriptDirectory.from_config(config)
    migration = scripts.get_revision("0042_major_option_merge")
    assert migration.down_revision == "0041_poll_roster_links"
    assert scripts.get_revision("0043_privacy_policy_body").down_revision == migration.revision

    metadata = sa.MetaData()
    majors = sa.Table(
        "major_options",
        metadata,
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(100), unique=True, nullable=False),
        sa.Column("sort_order", sa.Integer, nullable=False),
        sa.Column("is_active", sa.Boolean, nullable=False),
        sa.Column("updated_at", sa.DateTime, nullable=False),
    )
    users = sa.Table("users", metadata, sa.Column("major", sa.String(100)))
    roster = sa.Table("student_roster", metadata, sa.Column("major", sa.String(100)))
    legacy_spelling = "데이터사이언스·인공지능"
    roster_spelling = "데이터사이언스 ・ 인공지능"
    options = (
        (1, legacy_spelling, 40, True),
        (2, "소프트웨어", 20, False),
        (3, "데이터사이언스ㆍ인공지능", 10, False),
        (4, "데이터사이언스", 20, True),
        (5, "인공지능", 30, True),
        (6, "소프트웨어공학", 40, True),
        (7, "소프트웨어공학 및 컴퓨터시스템", 50, True),
        (8, "정보보호", 60, True),
        (9, "블록체인", 70, True),
        (10, "보안 및 블록체인", 80, True),
        (11, roster_spelling, 85, False),
        (12, "데이터사이언스 ･인공지능", 90, False),
        (13, "추가 전공", 91, False),
    )

    engine = sa.create_engine("sqlite://")
    with engine.begin() as connection:
        metadata.create_all(connection)
        connection.execute(
            majors.insert(),
            [
                {
                    "id": option_id,
                    "name": name,
                    "sort_order": sort_order,
                    "is_active": is_active,
                    "updated_at": datetime(2026, 10, 1, tzinfo=UTC).replace(tzinfo=None),
                }
                for option_id, name, sort_order, is_active in options
            ],
        )
        connection.execute(users.insert().values(major=legacy_spelling))
        connection.execute(roster.insert().values(major=roster_spelling))

        with Operations.context(MigrationContext.configure(connection)):
            migration.module.upgrade()

        ordered_options = sa.select(
            majors.c.id, majors.c.name, majors.c.sort_order, majors.c.is_active
        ).order_by(majors.c.sort_order)
        assert connection.execute(ordered_options).all() == [
            (3, "데이터사이언스ㆍ인공지능", 1, True),
            (2, "소프트웨어", 2, False),
            (4, "데이터사이언스", 3, True),
            (5, "인공지능", 4, True),
            (6, "소프트웨어공학", 5, True),
            (7, "소프트웨어공학 및 컴퓨터시스템", 6, True),
            (8, "정보보호", 7, True),
            (9, "블록체인", 8, True),
            (10, "보안 및 블록체인", 9, True),
            (13, "추가 전공", 10, False),
        ]
        assert connection.scalar(sa.select(users.c.major)) == legacy_spelling
        assert connection.scalar(sa.select(roster.c.major)) == roster_spelling

        merged_rows = connection.execute(sa.select(majors).order_by(majors.c.id)).all()
        with Operations.context(MigrationContext.configure(connection)):
            migration.module.upgrade()
        assert connection.execute(sa.select(majors).order_by(majors.c.id)).all() == merged_rows
