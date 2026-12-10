"""考试组卷、草稿、判卷、报告与事件写入单测。"""
import pytest
from sqlalchemy import select

from app.models import ErrorItem, ExamDraft, ExamReport, Outbox, StudyLog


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
    r = await client.post("/api/v1/textbooks", json={"title": "考试教材"}, headers=headers)
    book_id = r.json()["id"]
    r = await client.post(f"/api/v1/textbooks/{book_id}/units", json={"title": "U1"}, headers=headers)
    unit_id = r.json()["id"]
    r = await client.post(f"/api/v1/textbooks/units/{unit_id}/lessons", json={"title": "L1"}, headers=headers)
    lesson_id = r.json()["id"]
    for payload in (
        {"type": "word", "en": "apple", "zh": "苹果"},
        {"type": "word", "en": "banana", "zh": "香蕉"},
        {"type": "phrase", "en": "good morning", "zh": "早上好"},
        {"type": "sentence", "en": "I like apples.", "zh": "我喜欢苹果。"},
    ):
        r = await client.post(
            f"/api/v1/textbooks/lessons/{lesson_id}/items", json=payload, headers=headers
        )
        assert r.status_code == 201, r.text
    return lesson_id


@pytest.mark.asyncio
async def test_exam_flow_with_server_side_grading(client, db_session):
    manager = await register(client, "extea", "admin")
    learner = await register(client, "exstu")
    lesson_id = await make_lesson(client, manager)

    r = await client.post(
        "/api/v1/exams/paper",
        json={
            "scope": "lesson",
            "target": lesson_id,
            "count": 2,
            "duration": 10,
            "pass": 60,
            "kinds": ["zh-en", "choice"],
        },
        headers=learner,
    )
    assert r.status_code == 201, r.text
    paper = r.json()
    assert paper["total"] == 2
    assert all("answer" not in q for q in paper["questions"])
    assert paper["config"]["pass"] == 60
    paper_id = paper["paperId"]

    r = await client.get("/api/v1/exams/draft", headers=learner)
    assert r.status_code == 200 and r.json()["paperId"] == paper_id

    r = await client.put(
        "/api/v1/exams/draft",
        json={"answers": {"q0": "草稿答案"}, "index": 1},
        headers=learner,
    )
    assert r.status_code == 200, r.text
    assert r.json()["answers"]["q0"] == "草稿答案"

    stored = (await db_session.execute(select(ExamDraft))).scalar_one()
    questions = stored.draft["questions"]
    answers = {}
    for idx, q in enumerate(questions):
        if q["kind"] == "choice":
            correct_index = q["options"].index(q["answer"])
            wrong_index = 0 if correct_index != 0 else 1
            answers[q["id"]] = str(correct_index if idx == 0 else wrong_index)
        else:
            answers[q["id"]] = q["answer"] if idx == 0 else "错误答案"

    r = await client.post(
        "/api/v1/exams/submit",
        json={"paper_id": paper_id, "answers": answers, "duration_seconds": 35},
        headers=learner,
    )
    assert r.status_code == 200, r.text
    result = r.json()
    assert result["score"] == 50 and result["correct"] == 1 and result["pass"] == 60
    assert len(result["results"]) == 2
    assert any(not x["correct"] for x in result["results"])
    assert result["durationSec"] == 35

    r = await client.get("/api/v1/exams/draft", headers=learner)
    assert r.json() is None

    reports = (await db_session.execute(select(ExamReport))).scalars().all()
    assert len(reports) == 1 and reports[0].score == 50
    assert reports[0].report["weak"]

    logs = (await db_session.execute(select(StudyLog))).scalars().all()
    assert len(logs) == 1
    assert logs[0].exams == 1 and logs[0].practice == 2 and logs[0].seconds == 35

    outbox = (await db_session.execute(select(Outbox))).scalars().all()
    exam_events = [o for o in outbox if o.event_type == "exam.submitted"]
    assert len(exam_events) == 1
    assert exam_events[0].payload["data"]["pass"] is False

    r = await client.get("/api/v1/exams/reports", headers=learner)
    assert r.status_code == 200 and r.json()["total"] == 1
    report_id = r.json()["items"][0]["id"]
    r = await client.get(f"/api/v1/exams/reports/{report_id}", headers=learner)
    assert r.status_code == 200 and r.json()["score"] == 50

    # 错题回流后，错题专项组卷应包含刚做错的题
    wrong_result = next(x for x in result["results"] if not x["correct"])
    r = await client.post(
        "/api/v1/exams/paper",
        json={"scope": "errors", "count": 5, "duration": 5, "pass": 60},
        headers=learner,
    )
    assert r.status_code == 201, r.text
    item_ids = [q["itemId"] for q in r.json()["questions"]]
    wrong_item = (await db_session.execute(select(ErrorItem))).scalar_one()
    assert wrong_item.item_id in item_ids


@pytest.mark.asyncio
async def test_exam_draft_isolation_and_invalid_scope(client):
    manager = await register(client, "isottea", "admin")
    owner = await register(client, "isoe1")
    other = await register(client, "isoe2")
    lesson_id = await make_lesson(client, manager)

    r = await client.post(
        "/api/v1/exams/paper",
        json={"scope": "lesson", "target": lesson_id, "count": 1, "duration": 5},
        headers=owner,
    )
    assert r.status_code == 201, r.text
    paper_id = r.json()["paperId"]

    r = await client.post(
        "/api/v1/exams/submit", json={"paper_id": paper_id, "answers": {}}, headers=other
    )
    assert r.status_code == 404

    r = await client.post(
        "/api/v1/exams/paper", json={"scope": "unknown", "count": 1}, headers=owner
    )
    assert r.status_code == 400

    r = await client.delete("/api/v1/exams/draft", headers=owner)
    assert r.status_code == 200
    r = await client.get("/api/v1/exams/draft", headers=owner)
    assert r.json() is None
