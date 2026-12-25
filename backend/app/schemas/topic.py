from datetime import datetime

from pydantic import BaseModel, Field

# 24 hours: a sanity cap on typed timecodes, far beyond any real lesson.
MAX_VIDEO_SECONDS = 24 * 60 * 60


class TopicCreate(BaseModel):
    title: str
    video_url: str | None = None
    video_start_seconds: int | None = Field(default=None, ge=0, le=MAX_VIDEO_SECONDS)
    video_end_seconds: int | None = Field(default=None, gt=0, le=MAX_VIDEO_SECONDS)
    image_url: str | None = None


class TopicUpdate(BaseModel):
    title: str | None = None
    video_url: str | None = None
    # Unlike the other fields, null here means "clear it" (play the whole
    # video). Leave the keys out of the body to keep the current segment.
    video_start_seconds: int | None = Field(default=None, ge=0, le=MAX_VIDEO_SECONDS)
    video_end_seconds: int | None = Field(default=None, gt=0, le=MAX_VIDEO_SECONDS)
    image_url: str | None = None


class ReorderTopicsRequest(BaseModel):
    topic_ids: list[str]


class TopicOut(BaseModel):
    id: str
    book_id: str
    title: str
    position: int
    video_url: str | None = None
    video_start_seconds: int | None = None
    video_end_seconds: int | None = None
    image_url: str | None = None
    has_notes: bool = False
    question_count: int = 0
    created_at: datetime
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}


class TopicProgressOut(BaseModel):
    topic_id: str
    topic_title: str
    position: int
    has_video: bool
    has_image: bool
    image_url: str | None = None
    is_unlocked: bool
    is_complete: bool
    video_complete: bool
    quiz_complete: bool
    question_count: int
    score_percentage: float | None = None


class TopicNotesCreate(BaseModel):
    title: str
    content: dict


class TopicNotesOut(BaseModel):
    id: str
    topic_id: str
    title: str
    content: dict
    created_by: str | None = None
    created_at: datetime
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}
