"""认证 API 集成式单测：注册、登录、刷新、me、登出。"""
import pytest


@pytest.mark.asyncio
async def test_register_login_me_refresh(client):
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": "alice", "password": "secret123", "name": "爱丽丝", "role": "user"},
    )
    assert r.status_code == 201, r.text
    tokens = r.json()
    assert tokens["role"] == "user"
    assert tokens["access_token"] and tokens["refresh_token"]

    access = tokens["access_token"]
    r = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access}"})
    assert r.status_code == 200
    assert r.json()["username"] == "alice"

    r = await client.post(
        "/api/v1/auth/login", json={"username": "alice", "password": "secret123"}
    )
    assert r.status_code == 200

    r = await client.post(
        "/api/v1/auth/login", json={"username": "alice", "password": "wrong"}
    )
    assert r.status_code == 401

    r = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert r.status_code == 200
    assert r.json()["user_id"] == tokens["user_id"]


@pytest.mark.asyncio
async def test_duplicate_username_rejected(client):
    payload = {"username": "bob", "password": "pw1234", "name": "鲍勃"}
    assert (await client.post("/api/v1/auth/register", json=payload)).status_code == 201
    r = await client.post("/api/v1/auth/register", json=payload)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "CONFLICT"


@pytest.mark.asyncio
async def test_me_requires_token(client):
    r = await client.get("/api/v1/auth/me")
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_invalid_role_rejected(client):
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": "eve", "password": "pw1234", "name": " Eve", "role": "superuser"},
    )
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_short_password_rejected(client):
    """公开注册密码至少 6 位（兼容已存在的 6 位账号）。"""
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": "shortpw", "password": "1234", "name": "短密码"},
    )
    assert r.status_code == 422
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": "sixpwd", "password": "pw1234", "name": "六位密码"},
    )
    assert r.status_code == 201, r.text


@pytest.mark.asyncio
async def test_username_format_rejected(client):
    """用户名须为 2–32 位字母、数字或下划线，与前端规则一致。"""
    for name in ("a", "bad name!", "中文名"):
        r = await client.post(
            "/api/v1/auth/register",
            json={"username": name, "password": "pw1234", "name": "测试"},
        )
        assert r.status_code == 422, (name, r.text)
