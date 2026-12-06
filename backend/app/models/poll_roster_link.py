from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class PollRosterLink(Base):
    """An administrator-confirmed mapping between a voting account and the roster."""

    __tablename__ = "poll_roster_links"
    __table_args__ = (UniqueConstraint("roster_member_id", name="uq_poll_roster_links_roster_member_id"),)

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    roster_member_id: Mapped[int] = mapped_column(ForeignKey("student_roster.id", ondelete="CASCADE"))
