"""注册前用户名唯一性检查接口单测。"""
import pytest


@pytest.mark.asyncio
async def test_check_username_available(client):
    """未注册的用户名返回 available=true。"""
    r = await client.get("/api/v1/auth/check-username", params={"username": "brand_new_user"})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["available"] is True


@pytest.mark.asyncio
async def test_check_username_taken(client):
    """已注册用户名返回 available=false。"""
    reg = await client.post(
        "/api/v1/auth/register",
        json={"username": "taken_user", "password": "pw1234", "name": "taken_user", "role": "user"},
    )
    assert reg.status_code == 201, reg.text
    r = await client.get("/api/v1/auth/check-username", params={"username": "taken_user"})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["available"] is False


@pytest.mark.asyncio
async def test_check_username_invalid(client):
    """格式不合法返回校验错误。"""
    r = await client.get("/api/v1/auth/check-username", params={"username": "!"})
    assert r.status_code == 422, r.text
