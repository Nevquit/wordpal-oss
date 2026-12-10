"""用户/班级/审计 API 与 RBAC 测试。"""
import pytest


async def make_user(client, username, role="user", password="pw1234"):
    if role == "admin":
        info = await client.seed_admin(username, password)
        token = (await client.make_admin_headers(username, password))["Authorization"].split(" ", 1)[1]
        info.update(access_token=token)
        return info, {"Authorization": "Bearer " + token}
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": password, "name": username, "role": role},
    )
    assert r.status_code == 201, r.text
    return r.json(), {"Authorization": "Bearer " + r.json()["access_token"]}


@pytest.mark.asyncio
async def test_rbac_user_cannot_list_users(client):
    _, headers = await make_user(client, "userrbac", "user")
    r = await client.get("/api/v1/users", headers=headers)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.asyncio
async def test_admin_crud_user_and_audit(client):
    admin, admin_h = await make_user(client, "adminuser", "admin")
    # 提升为 admin 的注册本身带 admin 角色，直接可用
    r = await client.post(
        "/api/v1/users",
        json={
            "username": "newuser",
            "password": "pw1234",
            "name": "新学生",
            "role": "user",
            "grade": "七年级",
        },
        headers=admin_h,
    )
    assert r.status_code == 201, r.text
    uid = r.json()["id"]
    assert r.json()["role"] == "user"

    r = await client.get("/api/v1/users", headers=admin_h)
    assert r.status_code == 200
    assert any(u["id"] == uid for u in r.json())

    r = await client.patch(
        f"/api/v1/users/{uid}", json={"status": "disabled", "name": "改名学生"}, headers=admin_h
    )
    assert r.status_code == 200
    assert r.json()["status"] == "disabled"

    # 停用后本人登录失败
    r = await client.post(
        "/api/v1/auth/login", json={"username": "newuser", "password": "pw1234"}
    )
    assert r.status_code == 401

    r = await client.post(
        f"/api/v1/users/{uid}/reset-password", json={"password": "newpass123"}, headers=admin_h
    )
    assert r.status_code == 200

    r = await client.get("/api/v1/users/audit/logs", headers=admin_h)
    assert r.status_code == 200
    actions = [log["action"] for log in r.json()]
    assert "user.create" in actions and "user.patch" in actions and "user.reset_password" in actions

    r = await client.delete(f"/api/v1/users/{uid}", headers=admin_h)
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_user_cannot_create_users(client):
    _, user_h = await make_user(client, "roleuser", "user")
    r = await client.post(
        "/api/v1/users",
        json={"username": "x", "password": "pw1234", "name": "X"},
        headers=user_h,
    )
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_class_crud(client):
    _, admin_h = await make_user(client, "adminclass", "admin")
    r = await client.post(
        "/api/v1/users/classes", json={"grade": "七年级", "name": "一班"}, headers=admin_h
    )
    assert r.status_code == 201, r.text
    cid = r.json()["id"]

    r = await client.get("/api/v1/users/classes/list", headers=admin_h)
    assert r.status_code == 200
    assert any(c["id"] == cid for c in r.json())

    r = await client.delete(f"/api/v1/users/classes/{cid}", headers=admin_h)
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_disabled_user_cannot_access_me(client):
    admin, admin_h = await make_user(client, "admindisable", "admin")
    r = await client.post(
        "/api/v1/users",
        json={"username": "disabledone", "password": "pw1234", "name": "停用者", "role": "user"},
        headers=admin_h,
    )
    uid = r.json()["id"]
    await client.patch(f"/api/v1/users/{uid}", json={"status": "disabled"}, headers=admin_h)

    login = await client.post(
        "/api/v1/auth/login", json={"username": "disabledone", "password": "pw1234"}
    )
    assert login.status_code == 401
