"""公开注册越权回归测试：客户端不得通过 register 拿到 admin 角色/令牌。

管理员账号只能由 require_admin 保护的 POST /api/v1/users 创建，且必须走 TOTP 二次验证。
公开注册接口必须把 role 强制为 user，忽略客户端传入的任何 role。
"""
import pytest


REG_URL = "/api/v1/auth/register"


@pytest.mark.asyncio
async def test_register_cannot_create_admin(client):
    """即便客户端传 role=admin，注册结果也必须是普通 user。"""
    r = await client.post(
        REG_URL,
        json={
            "username": "evil_admin",
            "password": "secret123",
            "name": "越权测试",
            "role": "admin",
        },
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["role"] == "user", "公开注册不得返回 admin 角色"
    assert body.get("requires_totp") is not True, "注册不得触发/绕过管理员 TOTP 流程"
    assert body["access_token"] and body["refresh_token"], "应正常签发普通用户令牌"


@pytest.mark.asyncio
async def test_registered_admin_cannot_login_as_admin(client):
    """注册后登录仍是普通用户，不能拿到管理员令牌或 TOTP pending 令牌。"""
    await client.post(
        REG_URL,
        json={"username": "sneaky", "password": "secret123", "name": "越权", "role": "admin"},
    )
    r = await client.post(
        "/api/v1/auth/login", json={"username": "sneaky", "password": "secret123"}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["role"] == "user", "登录角色必须是 user"
    assert body.get("requires_totp") is not True, "普通用户不应进入 TOTP 流程"
    assert body["access_token"], "应直接拿到普通访问令牌"
    assert not body.get("pending_token"), "不应返回管理员 TOTP 中间令牌"


@pytest.mark.asyncio
async def test_register_role_invalid_value_still_forced_user(client):
    """任意非法角色值也不应影响注册角色（schema 层或 service 层强制 user）。"""
    r = await client.post(
        REG_URL,
        json={"username": "anyrole", "password": "secret123", "name": "角色", "role": "superuser"},
    )
    # 两种可接受行为：422 拒绝，或 201 但强制为 user；绝不能 201 返回 admin。
    if r.status_code == 201:
        assert r.json()["role"] == "user"
    else:
        assert r.status_code == 422
