"""health API 单元测试。"""
import pytest

from app import __version__


@pytest.mark.asyncio
async def test_health_ok(client):
    r = await client.get("/api/v1/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["status"] == "healthy"
    assert body["version"] == __version__


@pytest.mark.asyncio
async def test_health_db_ok(client):
    r = await client.get("/api/v1/health/db")
    assert r.status_code == 200
    assert r.json() == {"ok": True, "database": "connected"}


@pytest.mark.asyncio
async def test_openapi_has_health(client):
    r = await client.get("/openapi.json")
    assert r.status_code == 200
    paths = r.json()["paths"]
    assert "/api/v1/health" in paths
    assert "/api/v1/health/db" in paths


@pytest.mark.asyncio
async def test_404_is_error_envelope(client):
    r = await client.get("/api/v1/no-such-endpoint")
    assert r.status_code == 404
