"""topics: optional video segment (start/end seconds)

Revision ID: 031
Revises: 030
Create Date: 2026-12-25

Lets a tutor show only part of a video in a topic, so one long recording can
be split across chapters: each topic keeps its own copy of the URL plus the
part of it students see. Both columns NULL means "the whole video", which is
every existing topic, so no backfill is needed and the old code keeps working
against the new schema.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "031"
down_revision: Union[str, None] = "030"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("topics", sa.Column("video_start_seconds", sa.Integer(), nullable=True))
    op.add_column("topics", sa.Column("video_end_seconds", sa.Integer(), nullable=True))
    op.create_check_constraint(
        "ck_topics_video_start_non_negative",
        "topics",
        "video_start_seconds IS NULL OR video_start_seconds >= 0",
    )
    op.create_check_constraint(
        "ck_topics_video_end_after_start",
        "topics",
        "video_end_seconds IS NULL OR video_end_seconds > COALESCE(video_start_seconds, 0)",
    )


def downgrade() -> None:
    op.drop_constraint("ck_topics_video_end_after_start", "topics", type_="check")
    op.drop_constraint("ck_topics_video_start_non_negative", "topics", type_="check")
    op.drop_column("topics", "video_end_seconds")
    op.drop_column("topics", "video_start_seconds")
