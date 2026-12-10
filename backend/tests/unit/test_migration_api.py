"""本地学习数据迁移 API 单测。"""
from datetime import date

import pytest
from sqlalchemy import select

from app.models import ErrorItem, ExamDraft, ExamReport, StudentProgress, StudyLog


async def register(client, username, role="user"):
    if role == "admin":
        return await client.make_admin_headers(username)
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "pw1234", "name": username, "role": role},
    )
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


async def make_items(client, headers):
    r = await client.post("/api/v1/textbooks", json={"title": "迁移教材"}, headers=headers)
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
async def test_import_local_snapshot_is_idempotent(client, db_session):
    manager = await register(client, "mtea", "admin")
    learner = await register(client, "mstu")
    lesson_id, item_ids = await make_items(client, manager)
    headers = learner
    today = date.today().isoformat()

    payload = {
        "progress": [
            {
                "itemId": item_ids[0],
                "level": 3,
                "dueAt": today + "T00:00:00",
                "seen": 4,
                "correct": 3,
                "wrong": 1,
                "streak": 3,
                "mastered": True,
                "lastAt": today + "T08:00:00",
            },
            {"itemId": "missing-item", "level": 1},
        ],
        "errors": [
            {
                "id": "err_local_1",
                "itemId": item_ids[1],
                "wrongAnswer": "bananas",
                "correctAnswer": "banana",
                "count": 2,
                "lastAt": today + "T08:30:00",
                "sourceLesson": "L1",
                "mastered": False,
            },
            {"itemId": "missing-item"},
        ],
        "stats": [
            {
                "date": today,
                "seconds": 600,
                "practice": 10,
                "correct": 7,
                "wrong": 3,
                "reviews": 2,
                "exams": 1,
            }
        ],
        "exams": [
            {
                "id": "exam_local_1",
                "date": today,
                "config": {"scope": "lesson", "target": lesson_id, "pass": 60},
                "total": 10,
                "correct": 7,
                "score": 70,
                "pass": 60,
                "durationSec": 120,
                "results": [],
                "byType": {},
                "weak": [],
            }
        ],
        "draft": {
            "id": "draft_local_1",
            "config": {"scope": "lesson", "target": lesson_id, "pass": 60},
            "questions": [{"id": "q0", "itemId": item_ids[0]}],
            "answers": {},
        },
    }

    r = await client.post("/api/v1/migration/local", json=payload, headers=headers)
    assert r.status_code == 200, r.text
    stats = r.json()
    assert stats["progressImported"] == 1 and stats["progressSkipped"] == 1
    assert stats["errorsImported"] == 1 and stats["errorsSkipped"] == 1
    assert stats["statsImported"] == 1 and stats["examsImported"] == 1
    assert stats["draftImported"] is True

    r = await client.get("/api/v1/stats/overview", headers=headers)
    assert r.json()["minutes"] == 10 and r.json()["accuracy"] == 70
    r = await client.get("/api/v1/errors", headers=headers)
    assert r.json()["total"] == 1 and r.json()["items"][0]["wrongAnswer"] == "bananas"
    r = await client.get("/api/v1/exams/reports", headers=headers)
    assert r.json()["total"] == 1
    r = await client.get("/api/v1/exams/draft", headers=headers)
    assert r.json()["total"] == 1

    # 重复导入：进度/错题覆盖而不新增，考试报告按本地 id 跳过
    r = await client.post("/api/v1/migration/local", json=payload, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["examsSkipped"] == 1 and r.json()["examsImported"] == 0

    assert len((await db_session.execute(select(StudentProgress))).scalars().all()) == 1
    assert len((await db_session.execute(select(ErrorItem))).scalars().all()) == 1
    assert len((await db_session.execute(select(StudyLog))).scalars().all()) == 1
    assert len((await db_session.execute(select(ExamReport))).scalars().all()) == 1
    assert len((await db_session.execute(select(ExamDraft))).scalars().all()) == 1
