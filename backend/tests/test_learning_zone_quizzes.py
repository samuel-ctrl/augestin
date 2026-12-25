"""Learning Zone quiz list: one playable item per topic quiz.

Live rooms are created per topic, so each list item must carry a topic_id the
student portal can send to POST /api/quiz-rooms.
"""
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.book import Book
from app.models.book_assignment import BookAssignment
from app.models.question import Question
from app.models.quiz_progress import QuizProgress
from app.models.subject import Subject
from app.models.topic import Topic
from app.models.watch_progress import WatchProgress
from app.models.user import User
from app.services import live_quiz
from tests.conftest import student_headers


@pytest.fixture(autouse=True)
def _reset_rooms():
    live_quiz._rooms.clear()
    yield
    live_quiz._rooms.clear()


def _question(topic_id: uuid.UUID, n: int) -> Question:
    return Question(
        id=uuid.uuid4(),
        topic_id=topic_id,
        question_text=f"Q{n}?",
        option_a="A", option_b="B", option_c="C", option_d="D",
        correct_option="A",
        time_limit_seconds=30,
    )


@pytest.fixture
async def assigned_book_with_topics(
    db: AsyncSession, subject: Subject, tutor: User, student: User
) -> tuple[Book, list[Topic]]:
    book = Book(
        id=uuid.uuid4(),
        title="Algebra Basics",
        standard="5",
        subject_id=subject.id,
        created_by=str(tutor.id),
    )
    db.add(book)
    db.add(BookAssignment(id=uuid.uuid4(), book_id=book.id, student_id=student.id, assigned_by=tutor.id))
    topics = [
        Topic(id=uuid.uuid4(), book_id=book.id, title="Variables", position=0,
              video_url="https://youtu.be/abc", created_by=str(tutor.id)),
        # Video only: no quiz to list, but it must be watched before topic 2 opens.
        Topic(id=uuid.uuid4(), book_id=book.id, title="Video only", position=1,
              video_url="https://youtu.be/def", created_by=str(tutor.id)),
        Topic(id=uuid.uuid4(), book_id=book.id, title="Equations", position=2,
              created_by=str(tutor.id)),
    ]
    db.add_all(topics)
    db.add_all([_question(topics[0].id, 1), _question(topics[0].id, 2), _question(topics[2].id, 3)])
    await db.commit()
    return book, topics


@pytest.mark.asyncio
async def test_lists_one_item_per_topic_with_questions(
    client: AsyncClient, student: User, assigned_book_with_topics
):
    book, topics = assigned_book_with_topics
    res = await client.get("/api/students/books/quizzes", headers=student_headers(student))
    assert res.status_code == 200, res.text
    items = res.json()["items"]

    assert [i["topic_title"] for i in items] == ["Variables", "Equations"]
    assert [i["topic_id"] for i in items] == [str(topics[0].id), str(topics[2].id)]
    assert [i["question_count"] for i in items] == [2, 1]
    assert all(i["book_id"] == str(book.id) for i in items)
    assert all(i["subject_name"] == "Mathematics" for i in items)
    # Sequential unlock, same rule as self-study: nothing is watched yet.
    assert [i["is_quiz_unlocked"] for i in items] == [True, False]


@pytest.mark.asyncio
async def test_later_topic_unlocks_once_earlier_topics_complete(
    client: AsyncClient, db: AsyncSession, student: User, assigned_book_with_topics
):
    _, topics = assigned_book_with_topics
    for topic in topics[:2]:
        db.add(WatchProgress(id=uuid.uuid4(), student_id=student.id, topic_id=topic.id,
                             watch_percentage=100.0, completed=True))
    db.add(QuizProgress(id=uuid.uuid4(), student_id=student.id, topic_id=topics[0].id,
                        quiz_source="topic", is_started=True, is_completed=True))
    await db.commit()

    res = await client.get("/api/students/books/quizzes", headers=student_headers(student))
    assert [i["is_quiz_unlocked"] for i in res.json()["items"]] == [True, True]


@pytest.mark.asyncio
async def test_listed_topic_id_creates_a_live_room(
    client: AsyncClient, student: User, assigned_book_with_topics
):
    """Regression: the portal used to send book_id and got a 422."""
    listed = await client.get("/api/students/books/quizzes", headers=student_headers(student))
    item = listed.json()["items"][0]

    res = await client.post(
        "/api/quiz-rooms", json={"topic_id": item["topic_id"]}, headers=student_headers(student)
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["quiz_source"] == "topic"
    assert body["topic_id"] == item["topic_id"]
    assert body["quiz_name"] == "Variables"
