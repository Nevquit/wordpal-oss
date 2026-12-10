"""流量埋点单测：匿名 page_view 上报、登录/新用户事件、admin 看板聚合。"""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text


async def register_user(client, username):
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "pw1234", "name": username},
    )
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"], "id": r.json()["user_id"]}


async def count_events(db_session, event_type=None):
    sql = "SELECT COUNT(*) FROM site_events"
    params = {}
    if event_type:
        sql += " WHERE event_type = :t"
        params["t"] = event_type
    return (await db_session.execute(text(sql), params)).scalar_one()


@pytest.mark.asyncio
async def test_anonymous_page_view_tracking(client, db_session):
    """未登录也能上报访问，按访客 ID 区分独立访客。"""
    r1 = await client.post(
        "/api/v1/track", json={"event": "page_view", "visitor_id": "visitor-a1", "path": "/home"}
    )
    assert r1.status_code == 200, r1.text
    assert r1.json()["ok"] is True

    r2 = await client.post(
        "/api/v1/track", json={"event": "page_view", "visitor_id": "visitor-a1", "path": "/books"}
    )
    assert r2.status_code == 200, r2.text

    r3 = await client.post(
        "/api/v1/track", json={"event": "page_view", "visitor_id": "visitor-b2", "path": "/home"}
    )
    assert r3.status_code == 200, r3.text

    assert await count_events(db_session, "page_view") == 3

    # 非法事件类型（登录/注册只能由后端写，不接受客户端伪造）
    bad = await client.post("/api/v1/track", json={"event": "login", "visitor_id": "visitor-a1"})
    assert bad.status_code == 422, bad.text


@pytest.mark.asyncio
async def test_auth_events_written(client, db_session):
    """注册与登录成功时由后端写入事件，不依赖客户端上报。"""
    before_reg = await count_events(db_session, "register")
    before_login = await count_events(db_session, "login")

    user = await register_user(client, "traffic_user_1")
    assert await count_events(db_session, "register") == before_reg + 1

    r = await client.post(
        "/api/v1/auth/login", json={"username": "traffic_user_1", "password": "pw1234"}
    )
    assert r.status_code == 200, r.text
    assert await count_events(db_session, "login") == before_login + 1

    # 登录失败不写事件
    bad = await client.post(
        "/api/v1/auth/login", json={"username": "traffic_user_1", "password": "wrong-pass"}
    )
    assert bad.status_code == 401
    assert await count_events(db_session, "login") == before_login + 1


@pytest.mark.asyncio
async def test_admin_traffic_dashboard(client, db_session):
    """看板仅 admin 可读，返回今日概览与按日趋势。"""
    admin_headers = await client.make_admin_headers("traffic_admin")

    denied = await client.get("/api/v1/stats/admin/traffic")
    assert denied.status_code in (401, 403)

    await client.post("/api/v1/track", json={"event": "page_view", "visitor_id": "visitor-d1", "path": "/home"})
    await client.post("/api/v1/track", json={"event": "page_view", "visitor_id": "visitor-d1", "path": "/books"})
    await client.post("/api/v1/track", json={"event": "page_view", "visitor_id": "visitor-d2", "path": "/home"})
    await register_user(client, "traffic_user_2")

    r = await client.get("/api/v1/stats/admin/traffic?days=7", headers=admin_headers)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["today"]["views"] >= 3
    assert data["today"]["visitors"] >= 2
    assert data["today"]["registers"] >= 1
    assert data["days"] == 7
    assert len(data["trend"]) == 7
    today_item = data["trend"][-1]
    assert today_item["views"] >= 3
    assert "date" in today_item and "label" in today_item

    # 历史日期补一条，验证趋势按天归位
    old = (datetime.now(timezone.utc) - timedelta(days=2)).replace(tzinfo=None)
    await db_session.execute(
        text(
            "INSERT INTO site_events (id, event_type, visitor_id, user_id, path, created_at) "
            "VALUES ('evt_old_1', 'page_view', 'visitor-old', NULL, '/home', :at)"
        ),
        {"at": old},
    )
    await db_session.commit()
    r2 = await client.get("/api/v1/stats/admin/traffic?days=7", headers=admin_headers)
    assert r2.json()["trend"][-3]["views"] >= 1
