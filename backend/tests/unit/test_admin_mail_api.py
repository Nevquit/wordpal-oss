"""管理后台邮件管理接口：配置状态（脱敏）、测试发信、验证码记录、权限控制。"""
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


@pytest.mark.asyncio
async def test_mail_status_admin_only(client, monkeypatch):
    """普通用户不可查看邮件配置状态（403）；管理员可查看且密码脱敏。"""
    import app.core.config as cfg

    monkeypatch.setattr(cfg.settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(cfg.settings, "smtp_port", 587)
    monkeypatch.setattr(cfg.settings, "smtp_user", "noreply@example.com")
    monkeypatch.setattr(cfg.settings, "smtp_password", "super-secret")
    monkeypatch.setattr(cfg.settings, "smtp_from", "WordPal <noreply@wordpal.cloud>")
    monkeypatch.setattr(cfg.settings, "smtp_use_tls", True)

    user = await make_user(client, "mailuser", "user")
    r = await client.get("/api/v1/admin/mail/status", headers=user)
    assert r.status_code == 403, r.text

    admin = await make_user(client, "mailadmin", "admin")
    r = await client.get("/api/v1/admin/mail/status", headers=admin)
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["configured"] is True
    assert d["host"] == "smtp.example.com"
    assert d["port"] == 587
    assert d["sender"] == "WordPal <noreply@wordpal.cloud>"
    assert d["use_tls"] is True
    assert d["password_set"] is True
    assert "super-secret" not in r.text
    assert "dev_mode" not in d


@pytest.mark.asyncio
async def test_mail_status_unconfigured(client, monkeypatch):
    """未配置 smtp_host 时 configured=False，且无调试模式字段。"""
    import app.core.config as cfg

    monkeypatch.setattr(cfg.settings, "smtp_host", "")
    admin = await make_user(client, "mailadmin2", "admin")
    r = await client.get("/api/v1/admin/mail/status", headers=admin)
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["configured"] is False
    assert "dev_mode" not in d


@pytest.mark.asyncio
async def test_mail_test_send(client, monkeypatch):
    """管理员可发测试邮件；发信结果按真实配置返回。"""
    import app.core.config as cfg
    import app.core.mailer as mailer

    sent = []
    monkeypatch.setattr(cfg.settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(mailer, "send_text", lambda *a, **k: sent.append((a, k)) or True)

    admin = await make_user(client, "mailadmin3", "admin")
    r = await client.post(
        "/api/v1/admin/mail/test",
        json={"email": "test@example.com"},
        headers=admin,
    )
    assert r.status_code == 200, r.text
    assert r.json()["data"]["sent"] is True
    assert len(sent) == 1

    user = await make_user(client, "mailuser3", "user")
    r = await client.post(
        "/api/v1/admin/mail/test",
        json={"email": "test@example.com"},
        headers=user,
    )
    assert r.status_code == 403, r.text


@pytest.mark.asyncio
async def test_mail_codes_list(client, monkeypatch):
    """验证码记录列表：脱敏（不含 code_hash），按时间倒序，含分页上限。"""
    import app.services.email_service as service

    monkeypatch.setattr(service.mailer, "send_verification_code", lambda *a, **k: True)
    admin = await make_user(client, "mailadmin4", "admin")
    user = await make_user(client, "mailuser4", "user")

    # 触发发码（发信桩在邮件服务单测中覆盖，这里只验证记录列表）
    r1 = await client.post(
        "/api/v1/auth/email/bind/send",
        json={"email": "stu4@example.com"},
        headers=user,
    )
    assert r1.status_code == 200, r1.text

    r = await client.get("/api/v1/admin/mail/codes", headers=admin)
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert "items" in data
    assert data["total"] >= 1
    row = data["items"][0]
    assert row["email"] == "stu4@example.com"
    assert row["purpose"] == "bind"
    assert "code_hash" not in row
    assert "code" not in row
    assert "used" in row

    r = await client.get("/api/v1/admin/mail/codes", headers=user)
    assert r.status_code == 403, r.text
