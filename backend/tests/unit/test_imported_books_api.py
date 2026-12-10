"""「我的教材」云端同步 API 单测：User.imported_books 字段与读写接口。"""
import pytest


async def _register_and_token(client, username):
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "pw1234", "name": username, "role": "user"},
    )
    assert r.status_code == 201, r.text
    return r.json()["access_token"]


@pytest.mark.asyncio
async def test_me_contains_imported_books(client):
    """auth/me 返回 imported_books，默认空列表。"""
    token = await _register_and_token(client, "ib_me")
    r = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, r.text
    assert r.json()["imported_books"] == []


@pytest.mark.asyncio
async def test_save_and_load_imported_books(client):
    """PUT 保存教材 id 列表，GET 读回，持久化且去重。"""
    token = await _register_and_token(client, "ib_save")
    h = {"Authorization": f"Bearer {token}"}
    body = {"book_ids": ["bk_a", "bk_b", "bk_a"]}
    r = await client.put("/api/v1/me/imported-books", json=body, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["book_ids"] == ["bk_a", "bk_b"]

    r = await client.get("/api/v1/me/imported-books", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["book_ids"] == ["bk_a", "bk_b"]

    # me 也同步反映
    r = await client.get("/api/v1/auth/me", headers=h)
    assert r.json()["imported_books"] == ["bk_a", "bk_b"]


@pytest.mark.asyncio
async def test_overwrite_imported_books(client):
    """再次 PUT 全量覆盖（换电脑后本地为权威）。"""
    token = await _register_and_token(client, "ib_overwrite")
    h = {"Authorization": f"Bearer {token}"}
    await client.put("/api/v1/me/imported-books", json={"book_ids": ["bk_a", "bk_b"]}, headers=h)
    r = await client.put("/api/v1/me/imported-books", json={"book_ids": ["bk_c"]}, headers=h)
    assert r.status_code == 200, r.text
    r = await client.get("/api/v1/me/imported-books", headers=h)
    assert r.json()["data"]["book_ids"] == ["bk_c"]


@pytest.mark.asyncio
async def test_imported_books_requires_token(client):
    """未登录不能读写。"""
    assert (await client.get("/api/v1/me/imported-books")).status_code == 401
    assert (await client.put("/api/v1/me/imported-books", json={"book_ids": []})).status_code == 401
