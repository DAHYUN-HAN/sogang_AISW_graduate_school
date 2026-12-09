from pathlib import Path

import pytest
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from app.models.audit import OperationalAuditLog
from app.models.banner import Banner
from app.models.board import Board
from app.models.comment import Comment
from app.models.dues_payment import DuesPayment
from app.models.event import Event
from app.models.media import MediaAsset, PostAttachment
from app.models.post import Post
from app.models.registration import MajorOption
from app.models.student_roster import StudentRosterMember
from app.models.user import User
from app.security import utc_now
from app.seed import seed_reference_data
from sqlalchemy import select

_RETIRED_SLUGS = (
    "council-activity", "community-major", "community-paper", "community-seminar", "community-job",
    "club-apply", "study-apply", "alumni-directory", "gsa-feedback", "gsa-roadmap-benefits",
)
_OLD_MAJOR = "데이터사이언스ㆍ인공지능"
_NEW_MAJOR = "데이터사이언스·인공지능"


def _upgrade(db, revision):
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "alembic"))
    migration = ScriptDirectory.from_config(config).get_revision(revision)
    with Operations.context(MigrationContext.configure(db.connection())):
        migration.module.upgrade()
    db.expire_all()


def test_retirement_removes_only_the_selected_boards_without_reseeding(api):
    with api.session() as db:
        boards = [
            Board(name=slug, slug=slug, category="community",
                  is_active=slug == "council-activity", read_permission="admin")
            for slug in _RETIRED_SLUGS
        ]
        webinar = Board(name="Webinar", slug="webinar-notices", category="notices", board_type="notice")
        db.add_all([*boards, webinar])
        db.flush()
        posts = [Post(board_id=board.id, author_id=1, title=board.slug, content="Body") for board in boards]
        db.add_all([*posts, Post(board_id=webinar.id, author_id=1, title="Keep webinar", content="Body")])
        db.flush()
        post_ids = [post.id for post in posts]
        db.add_all([
            Comment(post_id=post_ids[0], author_id=1, content="Old comment"),
            PostAttachment(post_id=post_ids[0], media_id=1),
            OperationalAuditLog(actor_id=3, action="post.create", target_type="post", target_id=post_ids[0]),
        ])
        db.flush()

        _upgrade(db, "0047_retire_legacy_boards")
        assert not db.scalars(select(Post.id).where(Post.id.in_(post_ids))).all()
        assert not db.scalars(select(Comment.id).where(Comment.post_id.in_(post_ids))).all()
        assert not db.scalars(select(PostAttachment.id).where(PostAttachment.post_id.in_(post_ids))).all()
        assert db.get(MediaAsset, 1) is not None
        assert db.scalar(select(OperationalAuditLog.target_id)) == post_ids[0]
        assert db.scalar(select(Post.title).where(Post.board_id == webinar.id)) == "Keep webinar"
        assert not db.scalars(select(Board.id).where(Board.slug.in_(_RETIRED_SLUGS))).all()

        seed_reference_data(db)
        db.flush()
        assert not db.scalars(select(Board.id).where(Board.slug.in_(_RETIRED_SLUGS))).all()


@pytest.mark.parametrize("blocker", ("member-visible", "dues_payments", "events", "child board", "banner", "activity sources"))
def test_retirement_refuses_to_drop_visible_boards_or_live_relations(api, blocker):
    with api.session() as db:
        board = Board(
            name="Retired board", slug="club-apply", category="club",
            is_active=blocker == "member-visible",
        )
        db.add(board)
        db.flush()
        post = Post(board_id=board.id, author_id=1, title="Old post", content="Body")
        db.add(post)
        db.flush()
        board_id, post_id = board.id, post.id
        if blocker == "dues_payments":
            member = StudentRosterMember(student_number="A00001", name="Fixture", major="인공지능")
            db.add(member)
            db.flush()
            db.add(DuesPayment(roster_member_id=member.id, scope="ONCE", once_board_id=board_id))
        elif blocker == "events":
            db.add(Event(title="Linked event", category="event", start_at=utc_now(), notice_post_id=post_id))
        elif blocker == "child board":
            db.add(Board(
                name="Retained child", slug="retained-child", category="club",
                metadata_json={"admin_navigation": {"section": "club", "parent_board_id": board_id}},
            ))
        elif blocker == "banner":
            db.add(Banner(cta_href=f"https://www.aisw-campus.com/share/post/{post_id}"))
        elif blocker == "activity sources":
            db.add(Post(
                board_id=2, author_id=1, title="Keep activity", content="Body",
                metadata_json={"activity_source_post_id": str(post_id)},
            ))
        db.flush()

        with pytest.raises(RuntimeError, match=blocker):
            _upgrade(db, "0047_retire_legacy_boards")
        assert db.scalar(select(Board.id).where(Board.id == board_id)) == board_id
        assert db.scalar(select(Post.id).where(Post.id == post_id)) == post_id


@pytest.mark.parametrize("existing_target", (False, True))
def test_major_renames_only_the_exact_option_and_account_value(api, existing_target):
    with api.session() as db:
        original = MajorOption(name=_OLD_MAJOR, sort_order=3, is_active=not existing_target)
        single = MajorOption(name="데이터사이언스", sort_order=4, is_active=True)
        db.add_all([original, single])
        if existing_target:
            db.add(MajorOption(name=_NEW_MAJOR, sort_order=9, is_active=True))
        db.get(User, 1).major = _OLD_MAJOR
        db.get(User, 2).major = "데이터사이언스"
        db.get(User, 3).major = "데이터사이언스 ㆍ 인공지능"
        db.add(StudentRosterMember(student_number="A00001", name="Fixture", major=_OLD_MAJOR))
        db.flush()
        original_id = original.id

        _upgrade(db, "0048_major_middle_dot")

        options = db.execute(select(MajorOption.id, MajorOption.name, MajorOption.sort_order, MajorOption.is_active)
                             .order_by(MajorOption.sort_order)).all()
        assert options == [(original_id, _NEW_MAJOR, 3, True), (single.id, "데이터사이언스", 4, True)]
        assert db.scalars(select(User.major).order_by(User.id)).all() == [
            _NEW_MAJOR, "데이터사이언스", "데이터사이언스 ㆍ 인공지능",
        ]
        assert db.scalar(select(StudentRosterMember.major)) == _OLD_MAJOR
