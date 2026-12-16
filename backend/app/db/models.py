import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def gen_uuid() -> str:
    return str(uuid.uuid4())


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_uuid)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    workspaces = relationship("Workspace", back_populates="owner", cascade="all, delete-orphan")


class Workspace(Base):
    __tablename__ = "workspaces"
    __table_args__ = (
        CheckConstraint("engine_status IN ('running', 'paused', 'stopped')", name="ck_workspace_engine_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_uuid)
    owner_user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(180), default="مساحة الصدقة الجارية", nullable=False)
    show_deceased_field: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    deceased_name: Mapped[str] = mapped_column(String(180), default="", nullable=False)
    dedication_note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    contact_email: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    get_copy_url: Mapped[str] = mapped_column(String(500), default="https://wa.me/967717763050", nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Aden", nullable=False)
    engine_status: Mapped[str] = mapped_column(String(20), default="running", nullable=False)
    daily_post_limit: Mapped[int] = mapped_column(Integer, default=6, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    owner = relationship("User", back_populates="workspaces")


class SocialAccount(Base):
    __tablename__ = "social_accounts"
    __table_args__ = (
        UniqueConstraint("workspace_id", "platform", "page_id", name="uq_workspace_platform_page"),
        CheckConstraint("platform IN ('facebook', 'instagram')", name="ck_social_platform"),
        CheckConstraint("connection_status IN ('connected', 'expired', 'disconnected')", name="ck_social_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_uuid)
    workspace_id: Mapped[str] = mapped_column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    platform: Mapped[str] = mapped_column(String(32), nullable=False)
    page_id: Mapped[str] = mapped_column(String(128), nullable=False)
    page_name: Mapped[str] = mapped_column(String(200), nullable=False)
    encrypted_access_token: Mapped[str] = mapped_column(Text, nullable=False)
    token_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    connection_status: Mapped[str] = mapped_column(String(24), default="connected", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ContentItem(Base):
    __tablename__ = "content_library"
    __table_args__ = (
        CheckConstraint(
            "category IN ('quran', 'hadith', 'athkar_dua', 'sermon_quote', 'general')",
            name="ck_content_category",
        ),
        CheckConstraint(
            "verification_status IN ('verified', 'needs_review', 'rejected')",
            name="ck_content_verification_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_uuid)
    workspace_id: Mapped[str] = mapped_column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    body_text: Mapped[str] = mapped_column(Text, nullable=False)
    source_reference: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    hadith_grade: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    tags: Mapped[str] = mapped_column(Text, default="", nullable=False)
    verification_status: Mapped[str] = mapped_column(String(24), default="needs_review", nullable=False)
    publish_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class VerificationLog(Base):
    __tablename__ = "verification_logs"
    __table_args__ = (
        CheckConstraint("checked_by IN ('athar_verify_ai', 'human_reviewer')", name="ck_verif_checked_by"),
        CheckConstraint("status IN ('verified', 'needs_review', 'rejected')", name="ck_verif_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_uuid)
    workspace_id: Mapped[str] = mapped_column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    content_id: Mapped[str] = mapped_column(String(36), ForeignKey("content_library.id", ondelete="CASCADE"), index=True)
    checked_by: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    reasons: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    reviewer_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class CardDesign(Base):
    __tablename__ = "card_designs"
    __table_args__ = (
        CheckConstraint(
            "template_name IN ('emerald_classic', 'royal_gold', 'night_serenity', 'minimal_parchment')",
            name="ck_card_template",
        ),
        CheckConstraint("aspect_ratio IN ('1:1', '4:5', '9:16')", name="ck_card_ratio"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_uuid)
    workspace_id: Mapped[str] = mapped_column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    content_id: Mapped[str] = mapped_column(String(36), ForeignKey("content_library.id", ondelete="CASCADE"), index=True)
    template_name: Mapped[str] = mapped_column(String(40), nullable=False)
    aspect_ratio: Mapped[str] = mapped_column(String(16), nullable=False)
    custom_footer: Mapped[str] = mapped_column(Text, default="", nullable=False)
    rendered_image_url: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class PublishSchedule(Base):
    __tablename__ = "publish_schedule"
    __table_args__ = (
        CheckConstraint(
            "recurrence_rule IN ('once', 'daily', 'weekly', 'fajr_adhkar', 'morning_adhkar', 'evening_adhkar', 'friday_special')",
            name="ck_sched_recurrence",
        ),
        CheckConstraint(
            "status IN ('pending', 'processing', 'published', 'failed', 'cancelled')",
            name="ck_sched_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_uuid)
    workspace_id: Mapped[str] = mapped_column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    content_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("content_library.id", ondelete="SET NULL"), nullable=True)
    social_account_id: Mapped[str] = mapped_column(String(36), ForeignKey("social_accounts.id", ondelete="CASCADE"))
    card_design_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("card_designs.id", ondelete="SET NULL"), nullable=True)
    scheduled_for: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    recurrence_rule: Mapped[str] = mapped_column(String(32), default="once", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False)
    retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class PublishLog(Base):
    __tablename__ = "publish_logs"
    __table_args__ = (
        CheckConstraint("status IN ('success', 'failed')", name="ck_pub_log_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_uuid)
    workspace_id: Mapped[str] = mapped_column(String(36), ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    schedule_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("publish_schedule.id", ondelete="SET NULL"), nullable=True)
    social_account_id: Mapped[str] = mapped_column(String(36), ForeignKey("social_accounts.id", ondelete="CASCADE"))
    platform_post_id: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    error_message: Mapped[str] = mapped_column(Text, default="", nullable=False)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)