"""管理员 TOTP 两步登录 API 单测。"""
import pytest

from app.core.totp import generate_recovery_codes, hash_recovery, totp_code
from app.services import AuthService


async def make_admin(client, username="totpadmin"):
    # 公开注册强制 user；管理员由系统预置（等价 require_admin 建号），再走首次登录绑定 TOTP。
    return await client.seed_admin(username)


@pytest.mark.asyncio
async def test_user_login_unchanged(client):
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": "student1", "password": "pw1234", "name": "学生"},
    )
    assert r.status_code == 201
    r = await client.post(
        "/api/v1/auth/login", json={"username": "student1", "password": "pw1234"}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["access_token"] and body["role"] == "user"
    assert body.get("requires_totp") is not True


@pytest.mark.asyncio
async def test_admin_first_login_requires_setup(client):
    await make_admin(client)
    r = await client.post(
        "/api/v1/auth/login", json={"username": "totpadmin", "password": "pw1234"}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["requires_totp"] is True
    assert body["pending_token"] and not body["access_token"]
    assert body["totp_secret"] and "otpauth://totp/" in body["totp_uri"]


@pytest.mark.asyncio
async def test_pending_token_cannot_access_api(client):
    await make_admin(client)
    login = await client.post(
        "/api/v1/auth/login", json={"username": "totpadmin", "password": "pw1234"}
    )
    pending = login.json()["pending_token"]
    r = await client.get(
        "/api/v1/auth/me", headers={"Authorization": "Bearer " + pending}
    )
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_enable_requires_valid_code_then_returns_recovery_codes(client):
    await make_admin(client)
    login = await client.post(
        "/api/v1/auth/login", json={"username": "totpadmin", "password": "pw1234"}
    )
    body = login.json()
    pending, secret = body["pending_token"], body["totp_secret"]

    bad = await client.post(
        "/api/v1/auth/totp/enable", json={"pending_token": pending, "code": "000000"}
    )
    assert bad.status_code == 401

    code = totp_code(secret)
    good = await client.post(
        "/api/v1/auth/totp/enable", json={"pending_token": pending, "code": code}
    )
    assert good.status_code == 200, good.text
    out = good.json()
    assert out["access_token"] and out["role"] == "admin"
    assert len(out["recovery_codes"]) == 5
    r = await client.get(
        "/api/v1/auth/me", headers={"Authorization": "Bearer " + out["access_token"]}
    )
    assert r.status_code == 200 and r.json()["role"] == "admin"


@pytest.mark.asyncio
async def test_enabled_admin_login_and_verify(client):
    await make_admin(client)
    first = (
        await client.post(
            "/api/v1/auth/login", json={"username": "totpadmin", "password": "pw1234"}
        )
    ).json()
    enabled = await client.post(
        "/api/v1/auth/totp/enable",
        json={"pending_token": first["pending_token"], "code": totp_code(first["totp_secret"])},
    )
    assert enabled.status_code == 200
    secret = first["totp_secret"]

    second = (
        await client.post(
            "/api/v1/auth/login", json={"username": "totpadmin", "password": "pw1234"}
        )
    ).json()
    assert second["requires_totp"] is True
    assert second["pending_token"]
    assert not second.get("totp_secret")  # 已启用后不再回显密钥

    bad = await client.post(
        "/api/v1/auth/totp/verify", json={"pending_token": second["pending_token"], "code": "000000"}
    )
    assert bad.status_code == 401
    good = await client.post(
        "/api/v1/auth/totp/verify",
        json={"pending_token": second["pending_token"], "code": totp_code(secret)},
    )
    assert good.status_code == 200, good.text
    assert good.json()["access_token"]


@pytest.mark.asyncio
async def test_recovery_code_single_use(client):
    await make_admin(client)
    first = (
        await client.post(
            "/api/v1/auth/login", json={"username": "totpadmin", "password": "pw1234"}
        )
    ).json()
    enabled = (
        await client.post(
            "/api/v1/auth/totp/enable",
            json={"pending_token": first["pending_token"], "code": totp_code(first["totp_secret"])},
        )
    ).json()
    recovery = enabled["recovery_codes"][0]

    login = (
        await client.post(
            "/api/v1/auth/login", json={"username": "totpadmin", "password": "pw1234"}
        )
    ).json()
    good = await client.post(
        "/api/v1/auth/totp/verify",
        json={"pending_token": login["pending_token"], "code": recovery},
    )
    assert good.status_code == 200, good.text

    login2 = (
        await client.post(
            "/api/v1/auth/login", json={"username": "totpadmin", "password": "pw1234"}
        )
    ).json()
    reused = await client.post(
        "/api/v1/auth/totp/verify",
        json={"pending_token": login2["pending_token"], "code": recovery},
    )
    assert reused.status_code == 401
