"""错题本与复习计划 API 单测。"""
import pytest
from sqlalchemy import select

from app.models import Outbox, StudyLog


async def register(client, username, role="user"):
    if role == "admin":
        return await client.make_admin_headers(username)
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "pw1234", "name": username, "role": role},
    )
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


async def make_lesson(client, headers):
    r = await client.post("/api/v1/textbooks", json={"title": "复习教材"}, headers=headers)
    book_id = r.json()["id"]
    r = await client.post(f"/api/v1/textbooks/{book_id}/units", json={"title": "U1"}, headers=headers)
    unit_id = r.json()["id"]
    r = await client.post(f"/api/v1/textbooks/units/{unit_id}/lessons", json={"title": "L1"}, headers=headers)
    lesson_id = r.json()["id"]
    item_ids = []
    for payload in (
        {"type": "word", "en": "apple", "zh": "苹果"},
        {"type": "word", "en": "banana", "zh": "香蕉"},
    ):
        r = await client.post(
            f"/api/v1/textbooks/lessons/{lesson_id}/items", json=payload, headers=headers
        )
        item_ids.append(r.json()["id"])
    return lesson_id, item_ids


@pytest.mark.asyncio
async def test_error_book_list_master_and_delete(client, db_session):
    manager = await register(client, "revtea", "admin")
    learner = await register(client, "revstu")
    other = await register(client, "revother")
    lesson_id, item_ids = await make_lesson(client, manager)

    r = await client.post(
        "/api/v1/learning/sessions",
        json={"lesson_id": lesson_id, "item_ids": [item_ids[0]]},
        headers=learner,
    )
    session_id = r.json()["id"]
    r = await client.post(
        f"/api/v1/learning/sessions/{session_id}/answers",
        json={"item_id": item_ids[0], "correct": False, "wrong_answer": "appel"},
        headers=learner,
    )
    assert r.status_code == 200, r.text

    r = await client.get("/api/v1/errors", headers=learner)
    assert r.status_code == 200, r.text
    assert r.json()["total"] == 1
    error = r.json()["items"][0]
    assert error["en"] == "apple" and error["wrongAnswer"] == "appel"
    assert error["mastered"] is False

    r = await client.post(f"/api/v1/errors/{error['id']}/mastered", headers=other)
    assert r.status_code == 404

    r = await client.post(f"/api/v1/errors/{error['id']}/mastered", headers=learner)
    assert r.status_code == 200, r.text
    assert r.json()["mastered"] is True

    r = await client.get("/api/v1/errors?mastered=true", headers=learner)
    assert r.json()["total"] == 1
    r = await client.get("/api/v1/errors?mastered=false", headers=learner)
    assert r.json()["total"] == 0

    outbox = (await db_session.execute(select(Outbox))).scalars().all()
    mastered_events = [o for o in outbox if o.event_type == "error.mastered"]
    assert len(mastered_events) == 1

    r = await client.delete(f"/api/v1/errors/{error['id']}", headers=learner)
    assert r.status_code == 200
    assert r.json()["deleted"] == error["id"]


@pytest.mark.asyncio
async def test_review_queue_answer_and_complete(client, db_session):
    manager = await register(client, "qtea", "admin")
    learner = await register(client, "qstu")
    lesson_id, item_ids = await make_lesson(client, manager)

    r = await client.post(
        "/api/v1/learning/sessions",
        json={"lesson_id": lesson_id, "item_ids": [item_ids[0], item_ids[1]]},
        headers=learner,
    )
    session_id = r.json()["id"]
    for item_id in item_ids:
        r = await client.post(
            f"/api/v1/learning/sessions/{session_id}/answers",
            json={"item_id": item_id, "correct": True},
            headers=learner,
        )
        assert r.status_code == 200

    r = await client.get("/api/v1/review/queue", headers=learner)
    assert r.status_code == 200, r.text
    assert r.json()["total"] == 2
    assert {i["itemId"] for i in r.json()["items"]} == set(item_ids)

    r = await client.post(
        "/api/v1/review/answers",
        json={"item_id": item_ids[0], "correct": True, "seconds": 5},
        headers=learner,
    )
    assert r.status_code == 200, r.text
    assert r.json()["progress"]["level"] == 2

    r = await client.get("/api/v1/review/queue", headers=learner)
    assert item_ids[0] not in {i["itemId"] for i in r.json()["items"]}

    logs = (await db_session.execute(select(StudyLog))).scalars().all()
    assert len(logs) == 1
    assert logs[0].reviews == 1 and logs[0].seconds == 5

    r = await client.post(
        "/api/v1/review/complete",
        json={"reviewed": 2, "correct": 1, "duration_seconds": 30},
        headers=learner,
    )
    assert r.status_code == 200, r.text
    assert r.json()["accuracy"] == 50

    outbox = (await db_session.execute(select(Outbox))).scalars().all()
    review_events = [o for o in outbox if o.event_type == "review.completed"]
    assert len(review_events) == 1
    assert review_events[0].payload["data"]["accuracy"] == 50

    r = await client.post(
        "/api/v1/review/complete", json={"reviewed": 1, "correct": 2}, headers=learner
    )
    assert r.status_code == 400
