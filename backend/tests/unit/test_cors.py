"""CORS 白名单单测：localhost 与 127.0.0.1 四个前端端口都应拿到跨域响应头。"""
import pytest

from app.core.config import settings
from app.main import app

PORTS = [8000, 8001, 8002, 8003]


@pytest.mark.parametrize("host", ["localhost", "127.0.0.1"])
@pytest.mark.parametrize("port", PORTS)
@pytest.mark.asyncio
async def test_cors_allows_frontend_origins(client, host, port):
    origin = "http://%s:%d" % (host, port)
    r = await client.get("/api/v1/health", headers={"Origin": origin})
    assert r.status_code == 200
    assert r.headers.get("access-control-allow-origin") == origin


@pytest.mark.asyncio
async def test_cors_rejects_unknown_origin(client):
    r = await client.get("/api/v1/health", headers={"Origin": "http://evil.example.com"})
    assert r.status_code == 200
    assert r.headers.get("access-control-allow-origin") is None


def test_settings_include_both_hosts():
    for host in ("localhost", "127.0.0.1"):
        for port in PORTS:
            assert ("http://%s:%d" % (host, port)) in settings.cors_origins
