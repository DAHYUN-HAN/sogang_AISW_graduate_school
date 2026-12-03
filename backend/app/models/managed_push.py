from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.security import utc_now


class ManagedPushPolicy(Base):
    __tablename__ = "managed_push_policies"
    __table_args__ = (
        CheckConstraint(
            "audience IN ('active_admins', 'selected_admins', 'selected_members', 'author')",
            name="ck_managed_push_policy_audience",
        ),
    )

    event_type: Mapped[str] = mapped_column(String(32), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False)
    audience: Mapped[str] = mapped_column(String(20), nullable=False)
    revision: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class ManagedPushPolicyTarget(Base):
    __tablename__ = "managed_push_policy_targets"

    event_type: Mapped[str] = mapped_column(ForeignKey("managed_push_policies.event_type", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)


class ManagedPushDispatch(Base):
    __tablename__ = "managed_push_dispatches"
    __table_args__ = (
        UniqueConstraint("event_type", "post_id", "event_revision", name="uq_managed_push_case_event"),
        UniqueConstraint("created_by", "request_id", name="uq_managed_push_manual_request"),
        CheckConstraint("status IN ('queued', 'sending', 'complete', 'skipped')", name="ck_managed_push_dispatch_status"),
        Index("ix_managed_push_dispatches_post_created", "post_id", "created_at"),
        Index("ix_managed_push_dispatches_policy_pending", "event_type", "status", "policy_revision"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    post_id: Mapped[int | None] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    event_revision: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    policy_revision: Mapped[int | None] = mapped_column(Integer)
    audience: Mapped[str] = mapped_column(String(20), nullable=False)
    title: Mapped[str] = mapped_column(String(100), nullable=False)
    body: Mapped[str] = mapped_column(String(500), nullable=False)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    request_id: Mapped[str | None] = mapped_column(String(36))
    request_hash: Mapped[str | None] = mapped_column(String(64))
    recipient_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="queued", nullable=False)
    reason: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)


class ManagedPushRecipient(Base):
    __tablename__ = "managed_push_recipients"
    __table_args__ = (
        UniqueConstraint("dispatch_id", "user_id", name="uq_managed_push_dispatch_user"),
        CheckConstraint("status IN ('queued', 'sending', 'sent', 'accepted', 'delivered', 'failed', 'unknown', 'skipped')", name="ck_managed_push_recipient_status"),
        Index("ix_managed_push_recipients_pending", "status", "updated_at"),
        Index("ix_managed_push_recipients_user", "user_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    dispatch_id: Mapped[int] = mapped_column(ForeignKey("managed_push_dispatches.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    notification_id: Mapped[int | None] = mapped_column(ForeignKey("notifications.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(16), default="queued", nullable=False)
    reason: Mapped[str | None] = mapped_column(String(40))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)
