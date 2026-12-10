"""统计总览、每日趋势与掌握度 API 单测。"""
from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.db.mixins import utcnow
from app.models import ErrorItem, StudentProgress, StudyLog, User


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
    r = await client.post("/api/v1/textbooks", json={"title": "统计教材"}, headers=headers)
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
        assert r.status_code == 201, r.text
        item_ids.append(r.json()["id"])
    return lesson_id, item_ids


@pytest.mark.asyncio
async def test_stats_overview_trend_and_mastery(client, db_session):
    manager = await register(client, "sttea", "admin")
    learner = await register(client, "ststu")
    headers = learner
    lesson_id, item_ids = await make_lesson(client, manager)

    user = (await db_session.execute(select(User).where(User.username == "ststu"))).scalar_one()
    today = date.today().isoformat()
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    db_session.add_all(
        [
            StudyLog(
                user_id=user.id,
                date=today,
                seconds=600,
                practice=10,
                correct=7,
                wrong=3,
                reviews=2,
                exams=1,
            ),
            StudyLog(
                user_id=user.id,
                date=yesterday,
                seconds=300,
                practice=5,
                correct=4,
                wrong=1,
                reviews=0,
                exams=0,
            ),
        ]
    )
    db_session.add_all(
        [
            StudentProgress(
                user_id=user.id,
                item_id=item_ids[0],
                level=3,
                due_at=utcnow(),
                seen=4,
                correct=3,
                wrong=1,
                streak=3,
                mastered=True,
                last_at=utcnow(),
            ),
            StudentProgress(
                user_id=user.id,
                item_id=item_ids[1],
                level=1,
                due_at=utcnow(),
                seen=1,
                correct=0,
                wrong=1,
                streak=0,
                mastered=False,
                last_at=utcnow(),
            ),
        ]
    )
    db_session.add_all(
        [
            ErrorItem(
                user_id=user.id,
                item_id=item_ids[1],
                correct_answer="banana",
                count=1,
                last_at=utcnow(),
                mastered=False,
            )
        ]
    )
    await db_session.flush()

    r = await client.get("/api/v1/stats/overview", headers=headers)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["minutes"] == 15 and data["practice"] == 15
    assert data["correct"] == 11 and data["wrong"] == 4 and data["accuracy"] == 73
    assert data["exams"] == 1 and data["reviews"] == 2 and data["days"] == 2
    assert data["learned"] == 2 and data["mastered"] == 1 and data["masteryRate"] == 50
    assert data["errors"] == 1 and data["errorsMastered"] == 0

    r = await client.get("/api/v1/stats/trend?days=3", headers=headers)
    assert r.status_code == 200, r.text
    trend = r.json()["items"]
    assert len(trend) == 3
    assert trend[-1]["date"] == today and trend[-1]["minutes"] == 10 and trend[-1]["accuracy"] == 70
    assert trend[-2]["date"] == yesterday and trend[-2]["accuracy"] == 80
    assert trend[0]["practice"] == 0 and trend[0]["accuracy"] == 0

    r = await client.get(f"/api/v1/stats/mastery?lesson_id={lesson_id}", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json() == {"lessonId": lesson_id, "total": 2, "mastered": 1, "percent": 50}

    r = await client.get("/api/v1/stats/mastery", headers=headers)
    assert r.json()["percent"] == 50

    r = await client.get("/api/v1/stats/trend?days=0", headers=headers)
    assert r.status_code == 422

    r = await client.get("/api/v1/stats/mastery?lesson_id=missing", headers=headers)
    assert r.status_code == 404


@pytest.mark.asyncio
async def test_admin_activity_aggregates_all_students(client, db_session):
    """管理端学员行为：按全部学员的 study_logs 汇总，支持时间趋势/学员排行/行为类型分布。"""
    admin = await register(client, "act_admin", "admin")
    alice = await register(client, "act_alice")
    bob = await register(client, "act_bob")
    u_alice = (await db_session.execute(select(User).where(User.username == "act_alice"))).scalar_one()
    u_bob = (await db_session.execute(select(User).where(User.username == "act_bob"))).scalar_one()
    today = date.today().isoformat()
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    db_session.add_all([
        StudyLog(user_id=u_alice.id, date=today, seconds=1200, practice=20, correct=15, wrong=5, reviews=3, exams=1),
        StudyLog(user_id=u_alice.id, date=yesterday, seconds=600, practice=10, correct=8, wrong=2, reviews=1, exams=0),
        StudyLog(user_id=u_bob.id, date=today, seconds=300, practice=5, correct=3, wrong=2, reviews=0, exams=0),
    ])
    await db_session.commit()

    r = await client.get("/api/v1/stats/admin/activity?days=7", headers=admin)
    assert r.status_code == 200, r.text
    data = r.json()

    # 概览：全部学员合计
    assert data["summary"]["students"] == 2
    assert data["summary"]["minutes"] == round((1200 + 600 + 300) / 60)
    assert data["summary"]["practice"] == 35

    # 时间趋势：按日期聚合所有学员
    by_date = {i["date"]: i for i in data["trend"]["items"]}
    assert by_date[today]["minutes"] == round((1200 + 300) / 60)
    assert by_date[today]["practice"] == 25
    assert by_date[yesterday]["minutes"] == 10

    # 学员排行：按学习时长降序，含真实姓名
    ranking = data["ranking"]
    assert len(ranking) == 2
    assert ranking[0]["name"] == "act_alice"
    assert ranking[0]["minutes"] == 30
    assert ranking[0]["attempts"] == 30  # correct 23 + wrong 7
    assert ranking[1]["name"] == "act_bob"

    # 行为类型分布
    dist = data["distribution"]
    assert dist["practice"] == 35
    assert dist["reviews"] == 4
    assert dist["exams"] == 1
    assert dist["correct"] == 26 and dist["wrong"] == 9
