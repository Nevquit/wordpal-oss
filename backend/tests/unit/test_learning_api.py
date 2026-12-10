"""练习会话、答题、进度与事件写入的单测。"""
import pytest
from sqlalchemy import select

from app.models import ErrorItem, Outbox, StudyLog


async def register(client, username, role="user"):
    if role == "admin":
        return await client.make_admin_headers(username)
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "pw1234", "name": username, "role": role},
    )
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


async def make_lesson(client, headers, title="L1"):
    r = await client.post("/api/v1/textbooks", json={"title": "学习教材"}, headers=headers)
    assert r.status_code == 201, r.text
    book_id = r.json()["id"]
    r = await client.post(f"/api/v1/textbooks/{book_id}/units", json={"title": "U1"}, headers=headers)
    unit_id = r.json()["id"]
    r = await client.post(f"/api/v1/textbooks/units/{unit_id}/lessons", json={"title": title}, headers=headers)
    lesson_id = r.json()["id"]
    item_ids = []
    for payload in (
        {"type": "word", "en": "apple", "zh": "苹果"},
        {"type": "word", "en": "banana", "zh": "香蕉"},
        {"type": "phrase", "en": "good morning", "zh": "早上好"},
    ):
        r = await client.post(
            f"/api/v1/textbooks/lessons/{lesson_id}/items", json=payload, headers=headers
        )
        assert r.status_code == 201, r.text
        item_ids.append(r.json()["id"])
    return lesson_id, item_ids


@pytest.mark.asyncio
async def test_practice_flow_progress_error_and_events(client, db_session):
    manager = await register(client, "leartea", "admin")
    learner = await register(client, "learnstu")
    lesson_id, item_ids = await make_lesson(client, manager)

    r = await client.post(
        "/api/v1/learning/sessions",
        json={"lesson_id": lesson_id, "mode": "dictation", "limit": 3},
        headers=learner,
    )
    assert r.status_code == 201, r.text
    session = r.json()
    assert session["total"] == 3
    assert [i["id"] for i in session["items"]] == item_ids

    r = await client.post(
        f"/api/v1/learning/sessions/{session['id']}/answers",
        json={"item_id": item_ids[0], "correct": True, "seconds": 12},
        headers=learner,
    )
    assert r.status_code == 200, r.text
    assert r.json()["progress"]["streak"] == 1

    r = await client.post(
        f"/api/v1/learning/sessions/{session['id']}/answers",
        json={"item_id": item_ids[1], "correct": False, "wrong_answer": "bananas"},
        headers=learner,
    )
    assert r.status_code == 200, r.text
    assert r.json()["progress"]["wrong"] == 1

    r = await client.post(
        f"/api/v1/learning/sessions/{session['id']}/answers",
        json={"item_id": item_ids[2], "correct": True},
        headers=learner,
    )
    assert r.status_code == 200, r.text

    r = await client.get("/api/v1/learning/progress", headers=learner)
    assert r.status_code == 200
    assert r.json()["learned"] == 3
    assert any(p["itemId"] == item_ids[1] and p["wrong"] == 1 for p in r.json()["items"])

    errors = (await db_session.execute(select(ErrorItem))).scalars().all()
    assert len(errors) == 1
    assert errors[0].item_id == item_ids[1] and errors[0].wrong_answer == "bananas"

    r = await client.post(
        f"/api/v1/learning/sessions/{session['id']}/complete",
        json={"duration_seconds": 60},
        headers=learner,
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "completed"
    assert r.json()["correct"] == 2 and r.json()["wrong"] == 1

    # 重复交不受理，也不重复加分事件
    r = await client.post(
        f"/api/v1/learning/sessions/{session['id']}/complete", json={}, headers=learner
    )
    assert r.status_code == 200

    logs = (await db_session.execute(select(StudyLog))).scalars().all()
    assert len(logs) == 1
    assert logs[0].practice == 3 and logs[0].seconds == 72

    outbox = (await db_session.execute(select(Outbox))).scalars().all()
    types = [o.event_type for o in outbox]
    assert types.count("answer.submitted") == 3
    assert types.count("session.completed") == 1
    assert all(o.payload["source"] == "learning" and o.payload["userId"] for o in outbox)


@pytest.mark.asyncio
async def test_session_isolation_and_validation(client):
    manager = await register(client, "isotea", "admin")
    owner = await register(client, "isoowner")
    other = await register(client, "isoother")
    lesson_id, item_ids = await make_lesson(client, manager, "隔离测试")

    r = await client.post(
        "/api/v1/learning/sessions",
        json={"lesson_id": lesson_id, "item_ids": [item_ids[0]]},
        headers=owner,
    )
    assert r.status_code == 201, r.text
    session_id = r.json()["id"]

    r = await client.get(f"/api/v1/learning/sessions/{session_id}", headers=other)
    assert r.status_code == 404

    r = await client.post(
        f"/api/v1/learning/sessions/{session_id}/answers",
        json={"item_id": item_ids[1], "correct": True},
        headers=owner,
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"

    r = await client.post(
        "/api/v1/learning/sessions",
        json={"lesson_id": lesson_id, "item_ids": ["not-exist"]},
        headers=owner,
    )
    assert r.status_code == 400


@pytest.mark.asyncio
async def test_three_correct_answers_mark_error_mastered(client, db_session):
    manager = await register(client, "mastertea", "admin")
    learner = await register(client, "masterstu")
    lesson_id, item_ids = await make_lesson(client, manager, "掌握测试")

    r = await client.post(
        "/api/v1/learning/sessions",
        json={"lesson_id": lesson_id, "item_ids": [item_ids[0]]},
        headers=learner,
    )
    session_id = r.json()["id"]
    await client.post(
        f"/api/v1/learning/sessions/{session_id}/answers",
        json={"item_id": item_ids[0], "correct": False},
        headers=learner,
    )
    for _ in range(3):
        r = await client.post(
            f"/api/v1/learning/sessions/{session_id}/answers",
            json={"item_id": item_ids[0], "correct": True},
            headers=learner,
        )
        assert r.status_code == 200, r.text

    errors = (await db_session.execute(select(ErrorItem))).scalars().all()
    assert len(errors) == 1 and errors[0].mastered is True
    outbox = (await db_session.execute(select(Outbox))).scalars().all()
    assert any(o.event_type == "error.mastered" for o in outbox)
