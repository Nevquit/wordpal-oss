"""SMTP 走 HTTP CONNECT 代理：配置 smtp_proxy 时通过代理隧道连接。"""
import pytest


def test_connect_proxy_tunnel(monkeypatch):
    """proxy_connect 通过 CONNECT 建隧道，返回已连接的 socket。"""
    import app.core.smtp_proxy as sp

    class FakeSock:
        def __init__(self):
            self.sent = b''
            self.responses = [b'HTTP/1.1 200 Connection established\r\n\r\n']
        def connect(self, addr):
            self.addr = addr
        def sendall(self, data):
            self.sent += data
        def recv(self, n):
            return self.responses.pop(0)
        def settimeout(self, t):
            pass

    fake = FakeSock()
    monkeypatch.setattr(sp.socket, "socket", lambda *a, **k: fake)
    sock = sp.proxy_connect("smtp.qq.com", 465, "127.0.0.1", 7897)
    assert sock is fake
    assert b"CONNECT smtp.qq.com:465 HTTP/1.1" in fake.sent


def test_proxy_connect_rejects_non_200(monkeypatch):
    """代理返回非 200 时抛异常。"""
    import app.core.smtp_proxy as sp

    class FakeSock:
        def connect(self, addr): pass
        def sendall(self, data): pass
        def recv(self, n): return b'HTTP/1.1 502 Bad Gateway\r\n\r\n'
        def settimeout(self, t): pass
        def close(self): self.closed = True

    fake = FakeSock()
    monkeypatch.setattr(sp.socket, "socket", lambda *a, **k: fake)
    with pytest.raises(RuntimeError, match="502"):
        sp.proxy_connect("smtp.qq.com", 465, "127.0.0.1", 7897)
