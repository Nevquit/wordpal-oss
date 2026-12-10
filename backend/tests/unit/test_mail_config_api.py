"""邮件配置页面化：管理员可在页面读写 SMTP 配置，保存后即时生效并持久化。"""
import pytest


async def make_user(client, username, role="user"):
    if role == "admin":
        return await client.make_admin_headers(username)
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "pw1234", "name": username, "role": role},
    )
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


SAVE_PAYLOAD = {
    "host": "smtp.qq.com",
    "port": 587,
    "user": "noreply@qq.com",
    "password": "authcode123",
    "sender": "WordPal <noreply@qq.com>",
    "use_tls": True,
    "code_ttl_minutes": 10,
    "resend_cooldown_seconds": 30,
}


@pytest.mark.asyncio
async def test_mail_config_get_admin_only(client, monkeypatch):
    """GET /admin/mail/config：普通用户 403；管理员可读且密码不明文回显。"""
    import app.core.config as cfg

    monkeypatch.setattr(cfg.settings, "smtp_host", "smtp.env.com")
    user = await make_user(client, "cfguser", "user")
    r = await client.get("/api/v1/admin/mail/config", headers=user)
    assert r.status_code == 403, r.text

    admin = await make_user(client, "cfgadmin", "admin")
    r = await client.get("/api/v1/admin/mail/config", headers=admin)
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["host"] == "smtp.env.com"          # 未保存过则回退环境变量
    assert d["password_set"] is False
    assert "password" not in d


@pytest.mark.asyncio
async def test_mail_config_save_takes_effect(client):
    """PUT /admin/mail/config 后状态立即生效，密码只回显 password_set。"""
    admin = await make_user(client, "cfgsave", "admin")
    r = await client.put("/api/v1/admin/mail/config", json=SAVE_PAYLOAD, headers=admin)
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["host"] == "smtp.qq.com"
    assert d["port"] == 587
    assert d["code_ttl_minutes"] == 10
    assert d["password_set"] is True
    assert "authcode123" not in r.text

    r = await client.get("/api/v1/admin/mail/status", headers=admin)
    d = r.json()["data"]
    assert d["configured"] is True
    assert "dev_mode" not in d
    assert d["sender"] == "WordPal <noreply@qq.com>"
    assert d["code_ttl_minutes"] == 10
    assert "authcode123" not in r.text

    r = await client.get("/api/v1/admin/mail/config", headers=admin)
    assert r.json()["data"]["password_set"] is True
    assert "authcode123" not in r.text


@pytest.mark.asyncio
async def test_mail_config_save_admin_only(client):
    """普通用户不可修改 SMTP 配置。"""
    user = await make_user(client, "cfgsaveuser", "user")
    r = await client.put("/api/v1/admin/mail/config", json=SAVE_PAYLOAD, headers=user)
    assert r.status_code == 403, r.text


@pytest.mark.asyncio
async def test_mail_config_persists_after_runtime_reset(client):
    """清掉进程内缓存后仍能读到已保存配置（证明落库而非仅内存）。"""
    import app.core.mailer as mailer

    admin = await make_user(client, "cfgpersist", "admin")
    r = await client.put("/api/v1/admin/mail/config", json=SAVE_PAYLOAD, headers=admin)
    assert r.status_code == 200, r.text

    mailer.runtime.clear()
    r = await client.get("/api/v1/admin/mail/status", headers=admin)
    d = r.json()["data"]
    assert d["host"] == "smtp.qq.com"
    assert "dev_mode" not in d


@pytest.mark.asyncio
async def test_mail_config_reset_returns_to_env(client, monkeypatch):
    """DELETE /admin/mail/config 清除页面配置，回退环境变量默认值。"""
    import app.core.config as cfg

    admin = await make_user(client, "cfgreset", "admin")
    r = await client.put("/api/v1/admin/mail/config", json=SAVE_PAYLOAD, headers=admin)
    assert r.status_code == 200, r.text

    r = await client.delete("/api/v1/admin/mail/config", headers=admin)
    assert r.status_code == 200, r.text

    monkeypatch.setattr(cfg.settings, "smtp_host", "smtp.fallback.com")
    r = await client.get("/api/v1/admin/mail/status", headers=admin)
    d = r.json()["data"]
    assert d["host"] == "smtp.fallback.com"
    assert d["code_ttl_minutes"] == 5
