"""A topic can show only part of its video (start/end seconds).

One recording can be split across chapters: each topic stores its own copy of
the URL plus the segment students see. No segment means the whole video.
"""

import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.book import Book
from app.models.book_assignment import BookAssignment
from app.models.subject import Subject
from app.models.user import User
from tests.conftest import student_headers, tutor_headers

VIDEO_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
IMAGE_URL = "https://example.com/cover.jpg"


@pytest.fixture(autouse=True)
def _no_background_activity_log(monkeypatch):
    """Keep the activity-log task off the shared test connection.

    conftest points every session at one StaticPool connection. The
    middleware's fire-and-forget log write commits or rolls back on that same
    connection, so when it lands between a request's flush and commit the
    update is lost and these tests flake. Production has a connection per
    session, so this only affects tests.
    """
    monkeypatch.setattr("app.middleware.activity_log.log_activity_background", lambda **kwargs: None)


# Local fixtures: conftest's `book` still passes video_url to Book, a column
# that moved to topics in migration 027, so it fails before any test runs.
@pytest_asyncio.fixture
async def book(db: AsyncSession, subject: Subject, tutor: User) -> Book:
    b = Book(id=uuid.uuid4(), title="Physics", standard="5", subject_id=subject.id, created_by=str(tutor.id))
    db.add(b)
    await db.commit()
    await db.refresh(b)
    return b


@pytest_asyncio.fixture
async def assignment(db: AsyncSession, book: Book, student: User, tutor: User) -> BookAssignment:
    a = BookAssignment(id=uuid.uuid4(), book_id=book.id, student_id=student.id, assigned_by=tutor.id)
    db.add(a)
    await db.commit()
    return a


async def _create(client: AsyncClient, tutor: User, book: Book, **body):
    payload = {"title": "Chapter", **body}
    return await client.post(f"/api/books/{book.id}/topics", json=payload, headers=tutor_headers(tutor))


@pytest.mark.asyncio
class TestCreateTopicSegment:
    async def test_segment_is_stored_and_returned(self, client: AsyncClient, tutor: User, book: Book):
        resp = await _create(client, tutor, book, video_url=VIDEO_URL, video_start_seconds=60, video_end_seconds=300)
        assert resp.status_code == 201
        data = resp.json()
        assert data["video_start_seconds"] == 60
        assert data["video_end_seconds"] == 300

    async def test_no_segment_means_whole_video(self, client: AsyncClient, tutor: User, book: Book):
        resp = await _create(client, tutor, book, video_url=VIDEO_URL)
        assert resp.status_code == 201
        assert resp.json()["video_start_seconds"] is None
        assert resp.json()["video_end_seconds"] is None

    async def test_same_url_reused_with_different_segments(self, client: AsyncClient, tutor: User, book: Book):
        first = await _create(client, tutor, book, title="Chapter 1", video_url=VIDEO_URL,
                              video_start_seconds=60, video_end_seconds=300)
        second = await _create(client, tutor, book, title="Chapter 2", video_url=VIDEO_URL,
                               video_start_seconds=300, video_end_seconds=600)
        assert first.status_code == second.status_code == 201

        listed = (await client.get(f"/api/books/{book.id}/topics", headers=tutor_headers(tutor))).json()
        segments = {t["title"]: (t["video_url"], t["video_start_seconds"], t["video_end_seconds"]) for t in listed}
        assert segments["Chapter 1"] == (VIDEO_URL, 60, 300)
        assert segments["Chapter 2"] == (VIDEO_URL, 300, 600)

    async def test_start_only_and_end_only_are_allowed(self, client: AsyncClient, tutor: User, book: Book):
        start_only = await _create(client, tutor, book, video_url=VIDEO_URL, video_start_seconds=90)
        end_only = await _create(client, tutor, book, video_url=VIDEO_URL, video_end_seconds=90)
        assert start_only.status_code == end_only.status_code == 201
        assert (start_only.json()["video_start_seconds"], start_only.json()["video_end_seconds"]) == (90, None)
        assert (end_only.json()["video_start_seconds"], end_only.json()["video_end_seconds"]) == (None, 90)

    async def test_end_must_be_after_start(self, client: AsyncClient, tutor: User, book: Book):
        resp = await _create(client, tutor, book, video_url=VIDEO_URL, video_start_seconds=300, video_end_seconds=300)
        assert resp.status_code == 400
        assert "after the start" in resp.json()["detail"]

    async def test_negative_start_is_rejected(self, client: AsyncClient, tutor: User, book: Book):
        resp = await _create(client, tutor, book, video_url=VIDEO_URL, video_start_seconds=-5)
        assert resp.status_code == 422

    async def test_segment_needs_a_video(self, client: AsyncClient, tutor: User, book: Book):
        resp = await _create(client, tutor, book, image_url=IMAGE_URL, video_start_seconds=0, video_end_seconds=60)
        assert resp.status_code == 400
        assert "video URL" in resp.json()["detail"]


@pytest.mark.asyncio
class TestUpdateTopicSegment:
    async def _topic(self, client: AsyncClient, tutor: User, book: Book, **body) -> str:
        resp = await _create(client, tutor, book, video_url=VIDEO_URL, **body)
        assert resp.status_code == 201
        return resp.json()["id"]

    async def _put(self, client: AsyncClient, tutor: User, topic_id: str, body: dict):
        return await client.put(f"/api/topics/{topic_id}", json=body, headers=tutor_headers(tutor))

    async def test_adds_a_segment_to_an_existing_topic(self, client: AsyncClient, tutor: User, book: Book):
        topic_id = await self._topic(client, tutor, book)
        resp = await self._put(client, tutor, topic_id, {"video_start_seconds": 120, "video_end_seconds": 240})
        assert resp.status_code == 200
        assert (resp.json()["video_start_seconds"], resp.json()["video_end_seconds"]) == (120, 240)

    async def test_leaving_keys_out_keeps_the_segment(self, client: AsyncClient, tutor: User, book: Book):
        topic_id = await self._topic(client, tutor, book, video_start_seconds=120, video_end_seconds=240)
        resp = await self._put(client, tutor, topic_id, {"title": "Renamed"})
        assert resp.status_code == 200
        assert resp.json()["title"] == "Renamed"
        assert (resp.json()["video_start_seconds"], resp.json()["video_end_seconds"]) == (120, 240)

    async def test_explicit_nulls_clear_the_segment(self, client: AsyncClient, tutor: User, book: Book):
        topic_id = await self._topic(client, tutor, book, video_start_seconds=120, video_end_seconds=240)
        resp = await self._put(client, tutor, topic_id, {"video_start_seconds": None, "video_end_seconds": None})
        assert resp.status_code == 200
        assert (resp.json()["video_start_seconds"], resp.json()["video_end_seconds"]) == (None, None)

    async def test_end_is_checked_against_the_stored_start(self, client: AsyncClient, tutor: User, book: Book):
        topic_id = await self._topic(client, tutor, book, video_start_seconds=120, video_end_seconds=240)
        resp = await self._put(client, tutor, topic_id, {"video_end_seconds": 60})
        assert resp.status_code == 400

        current = (await client.get(f"/api/topics/{topic_id}", headers=tutor_headers(tutor))).json()
        assert (current["video_start_seconds"], current["video_end_seconds"]) == (120, 240)


@pytest.mark.asyncio
async def test_student_sees_the_segment(
    client: AsyncClient, tutor: User, student: User, book: Book, assignment: BookAssignment
):
    created = await _create(client, tutor, book, video_url=VIDEO_URL, video_start_seconds=60, video_end_seconds=300)
    resp = await client.get(f"/api/topics/{created.json()['id']}", headers=student_headers(student))
    assert resp.status_code == 200
    assert (resp.json()["video_start_seconds"], resp.json()["video_end_seconds"]) == (60, 300)
