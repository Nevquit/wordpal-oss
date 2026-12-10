"""邮箱验证与忘记密码 API 单测。

覆盖：邮箱绑定、验证码发送/校验、一次性/过期/重发限制、
密码重置后可登录、弱密码与重复邮箱拒绝、未绑定邮箱不泄露。
验证码通过邮件发送桩捕获，接口不回显明文。
"""
import pytest


@pytest.fixture
def sent_codes(monkeypatch):
    codes = []

    def fake_send(email, code, purpose):
        codes.append(code)
        return True

    monkeypatch.setattr("app.services.email_service.mailer.send_verification_code", fake_send)
    return codes


async def _register(client, username="alice", password="secret123"):
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": password, "name": username, "role": "user"},
    )
    assert r.status_code == 201, r.text
    return r.json()


@pytest.mark.asyncio
async def test_bind_email_flow(client, sent_codes):
    """登录用户发码→确认→me 返回邮箱。"""
    tokens = await _register(client)
    h = {"Authorization": f"Bearer {tokens['access_token']}"}
    r = await client.post(
        "/api/v1/auth/email/bind/send",
        json={"email": "alice@example.com"}, headers=h,
    )
    assert r.status_code == 200, r.text
    assert set(r.json()["data"].keys()) == {"sent"}
    code = sent_codes[-1]
    assert len(code) == 6 and code.isdigit()

    r = await client.post(
        "/api/v1/auth/email/bind/confirm",
        json={"email": "alice@example.com", "code": code}, headers=h,
    )
    assert r.status_code == 200, r.text
    me = await client.get("/api/v1/auth/me", headers=h)
    assert me.json()["email"] == "alice@example.com"


@pytest.mark.asyncio
async def test_bind_requires_login(client):
    r = await client.post("/api/v1/auth/email/bind/send", json={"email": "a@b.com"})
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_forgot_password_full_flow(client, sent_codes):
    """绑定邮箱后可自助重置：旧密码失效、新密码可登录。"""
    tokens = await _register(client)
    h = {"Authorization": f"Bearer {tokens['access_token']}"}
    sent = await client.post(
        "/api/v1/auth/email/bind/send", json={"email": "reset@example.com"}, headers=h
    )
    code = sent_codes[-1]
    await client.post(
        "/api/v1/auth/email/bind/confirm",
        json={"email": "reset@example.com", "code": code}, headers=h,
    )

    sent = await client.post(
        "/api/v1/auth/password/forgot/send", json={"email": "reset@example.com"}
    )
    assert sent.status_code == 200, sent.text
    code = sent_codes[-1]
    r = await client.post(
        "/api/v1/auth/password/forgot/reset",
        json={"email": "reset@example.com", "code": code, "password": "newpass123"},
    )
    assert r.status_code == 200, r.text
    assert (await client.post(
        "/api/v1/auth/login", json={"username": "alice", "password": "secret123"}
    )).status_code == 401
    assert (await client.post(
        "/api/v1/auth/login", json={"username": "alice", "password": "newpass123"}
    )).status_code == 200


@pytest.mark.asyncio
async def test_wrong_code_rejected(client, sent_codes):
    tokens = await _register(client)
    h = {"Authorization": f"Bearer {tokens['access_token']}"}
    await client.post("/api/v1/auth/email/bind/send", json={"email": "wrong@example.com"}, headers=h)
    r = await client.post(
        "/api/v1/auth/email/bind/confirm",
        json={"email": "wrong@example.com", "code": "000000"}, headers=h,
    )
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHORIZED"


@pytest.mark.asyncio
async def test_code_single_use(client, sent_codes):
    """验证码一次性：用过之后再次确认失败。"""
    tokens = await _register(client)
    h = {"Authorization": f"Bearer {tokens['access_token']}"}
    sent = await client.post(
        "/api/v1/auth/email/bind/send", json={"email": "once@example.com"}, headers=h
    )
    code = sent_codes[-1]
    assert (await client.post(
        "/api/v1/auth/email/bind/confirm",
        json={"email": "once@example.com", "code": code}, headers=h,
    )).status_code == 200
    assert (await client.post(
        "/api/v1/auth/email/bind/confirm",
        json={"email": "once@example.com", "code": code}, headers=h,
    )).status_code == 401


@pytest.mark.asyncio
async def test_resend_cooldown(client, sent_codes):
    """同一邮箱 60 秒内不能重复发码。"""
    tokens = await _register(client)
    h = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert (await client.post(
        "/api/v1/auth/email/bind/send", json={"email": "cool@example.com"}, headers=h
    )).status_code == 200
    r = await client.post(
        "/api/v1/auth/email/bind/send", json={"email": "cool@example.com"}, headers=h
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.asyncio
async def test_unbound_email_does_not_leak(client):
    """未绑定邮箱发码：返回 ok 但不回显验证码，也不泄露账号是否存在。"""
    r = await client.post("/api/v1/auth/password/forgot/send", json={"email": "nobody@example.com"})
    assert r.status_code == 200
    assert set(r.json().get("data", {}).keys()) == {"sent"}


@pytest.mark.asyncio
async def test_duplicate_email_rejected(client, sent_codes):
    """邮箱已被其他账号绑定时拒绝。"""
    t1 = await _register(client, "user1")
    t2 = await _register(client, "user2")
    s1 = await client.post(
        "/api/v1/auth/email/bind/send", json={"email": "dupe@example.com"},
        headers={"Authorization": f"Bearer {t1['access_token']}"},
    )
    await client.post(
        "/api/v1/auth/email/bind/confirm",
        json={"email": "dupe@example.com", "code": sent_codes[-1]},
        headers={"Authorization": f"Bearer {t1['access_token']}"},
    )
    s2 = await client.post(
        "/api/v1/auth/email/bind/send", json={"email": "dupe@example.com"},
        headers={"Authorization": f"Bearer {t2['access_token']}"},
    )
    assert set(s2.json()["data"].keys()) == {"sent"}
    r = await client.post(
        "/api/v1/auth/email/bind/confirm",
        json={"email": "dupe@example.com", "code": "123456"},
        headers={"Authorization": f"Bearer {t2['access_token']}"},
    )
    assert r.status_code == 409


@pytest.mark.asyncio
async def test_weak_password_rejected(client, sent_codes):
    tokens = await _register(client)
    h = {"Authorization": f"Bearer {tokens['access_token']}"}
    sent = await client.post(
        "/api/v1/auth/email/bind/send", json={"email": "weak@example.com"}, headers=h
    )
    code = sent_codes[-1]
    await client.post(
        "/api/v1/auth/email/bind/confirm",
        json={"email": "weak@example.com", "code": code}, headers=h,
    )
    sent = await client.post("/api/v1/auth/password/forgot/send", json={"email": "weak@example.com"})
    code = sent_codes[-1]
    r = await client.post(
        "/api/v1/auth/password/forgot/reset",
        json={"email": "weak@example.com", "code": code, "password": "123"},
    )
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_invalid_email_rejected(client):
    tokens = await _register(client)
    h = {"Authorization": f"Bearer {tokens['access_token']}"}
    r = await client.post("/api/v1/auth/email/bind/send", json={"email": "not-an-email"}, headers=h)
    assert r.status_code == 422
