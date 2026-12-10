"""发信失败时把具体 SMTP 错误回传给管理后台，便于排错。"""
import pytest


async def make_admin(client, username):
    return await client.make_admin_headers(username)


CONFIG = {
    "host": "smtp.example.com", "port": 465, "user": "noreply@example.com",
    "password": "pw", "sender": "noreply@example.com", "use_tls": False,
    "code_ttl_minutes": 5, "resend_cooldown_seconds": 60,
}


def test_send_text_detailed_returns_error(monkeypatch):
    """send_text_detailed 在 SMTP 异常时返回 (False, 具体错误文本)。"""
    import app.core.mailer as mailer

    def boom(*a, **k):
        raise OSError("connection refused")

    monkeypatch.setattr(mailer.smtplib, "SMTP_SSL", boom)
    monkeypatch.setattr(mailer, "runtime", _runtime_with(CONFIG))
    sent, err = mailer.send_text_detailed("to@example.com", "s", "t")
    assert sent is False
    assert "connection refused" in err


@pytest.mark.asyncio
async def test_mail_test_shows_error_detail(client, monkeypatch):
    """测试发信接口把具体错误放进 data.error，不再只给笼统提示。"""
    import app.core.mailer as mailer

    def fake_send(*a, **k):
        mailer.last_error = "SMTPAuthenticationError: 535 Login Fail: 授权码错误"
        return False
    monkeypatch.setattr(mailer, "send_text", fake_send)
    admin = await make_admin(client, "mailerradmin")
    r = await client.put("/api/v1/admin/mail/config", json=CONFIG, headers=admin)
    assert r.status_code == 200, r.text

    r = await client.post("/api/v1/admin/mail/test", json={"email": "to@example.com"}, headers=admin)
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["sent"] is False
    assert "535 Login Fail" in d["error"]


def test_send_text_uses_proxy_when_configured(monkeypatch):
    """配置 smtp_proxy 时，通过代理隧道建立 SMTP 连接。"""
    import app.core.mailer as mailer

    calls = []

    class FakeSock:
        def connect(self, addr): calls.append(addr)
        def sendall(self, data): pass
        def recv(self, n): return b'HTTP/1.1 200 Connection established\r\n\r\n'
        def settimeout(self, t): pass

    monkeypatch.setattr(mailer.smtplib.socket, "socket", lambda *a, **k: FakeSock())
    cfg = dict(CONFIG)
    cfg["proxy"] = "127.0.0.1:7897"
    monkeypatch.setattr(mailer, "runtime", _runtime_with(cfg))
    # SMTP_SSL 会用 socket 建连；握手阶段会因假 socket 失败，只需验证走了代理
    try:
        mailer.send_text("to@example.com", "s", "t")
    except Exception:
        pass
    assert any("127.0.0.1" in str(c) for c in calls), calls


def _runtime_with(cfg_dict):
    """构造一个返回指定配置的 runtime 桩。"""
    from app.core.mail_runtime import MailSettings

    class Stub:
        def current(self):
            return MailSettings(**cfg_dict)
    return Stub()
