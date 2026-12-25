import uuid

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.audit import AuditBase


class Topic(AuditBase):
    __tablename__ = "topics"
    __table_args__ = (
        Index("ix_topics_book_id", "book_id"),
        Index("ix_topics_book_position", "book_id", "position"),
        CheckConstraint(
            "video_start_seconds IS NULL OR video_start_seconds >= 0",
            name="ck_topics_video_start_non_negative",
        ),
        CheckConstraint(
            "video_end_seconds IS NULL OR video_end_seconds > COALESCE(video_start_seconds, 0)",
            name="ck_topics_video_end_after_start",
        ),
    )

    book_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("books.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    video_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The part of the video this topic shows. Both NULL = the whole video.
    # Either may be set alone: start only plays to the end, end only plays
    # from the beginning. Lets one recording be split across topics.
    video_start_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    video_end_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    image_url: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Relationships
    book = relationship("Book", back_populates="topics")
    notes = relationship("TopicNotes", back_populates="topic", cascade="all, delete-orphan", uselist=False)
    questions = relationship("Question", back_populates="topic", cascade="all, delete-orphan")
    watch_progress = relationship("WatchProgress", back_populates="topic", cascade="all, delete-orphan")
    quiz_progress = relationship("QuizProgress", back_populates="topic", cascade="all, delete-orphan")
