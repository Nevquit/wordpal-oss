"""访客只读：教材目录/详情/内容树可匿名浏览，写操作仍需登录。"""
import pytest


async def make_admin(client, username):
    await client.seed_admin(username)
    headers = (await client.make_admin_headers(username))["Authorization"]
    return {"Authorization": headers}


@pytest.mark.asyncio
async def test_guest_can_browse_catalog_book_and_tree(client):
    admin = await make_admin(client, "guest_admin")
    r = await client.post("/api/v1/textbooks", json={"title": "访客可见教材"}, headers=admin)
    assert r.status_code == 201, r.text
    book_id = r.json()["id"]

    r = await client.get("/api/v1/textbooks/catalog")
    assert r.status_code == 200, r.text
    assert any(b["title"] == "访客可见教材" for b in r.json())

    r = await client.get(f"/api/v1/textbooks/{book_id}")
    assert r.status_code == 200, r.text
    assert r.json()["id"] == book_id

    r = await client.get(f"/api/v1/textbooks/{book_id}/tree")
    assert r.status_code == 200, r.text
    tree = r.json()
    assert tree["id"] == book_id and isinstance(tree["units"], list)


@pytest.mark.asyncio
async def test_invalid_token_falls_back_to_guest_for_read(client):
    r = await client.get(
        "/api/v1/textbooks/catalog", headers={"Authorization": "Bearer not-a-valid-token"}
    )
    assert r.status_code == 200, r.text
    assert isinstance(r.json(), list)


@pytest.mark.asyncio
async def test_guest_sees_private_book_but_cannot_apply(client):
    admin = await make_admin(client, "guest_private_admin")
    r = await client.post("/api/v1/textbooks", json={"title": "私有教材"}, headers=admin)
    book_id = r.json()["id"]
    await client.patch(
        f"/api/v1/textbooks/{book_id}", json={"visible_users": ["some-user-id"]}, headers=admin
    )

    r = await client.get("/api/v1/textbooks/catalog")
    row = next(b for b in r.json() if b["id"] == book_id)
    assert row["visibility"] == "private", "访客也应看到私有教材标记"

    r = await client.post(
        f"/api/v1/textbooks/{book_id}/access-request", json={"reason": "想学习"}
    )
    assert r.status_code == 401, "申请访问属于写操作，访客必须先注册登录"


@pytest.mark.asyncio
async def test_write_endpoints_still_require_auth(client):
    r = await client.post("/api/v1/textbooks", json={"title": "匿名不能建"})
    assert r.status_code == 401, r.text

    r = await client.get("/api/v1/me/imported-books")
    assert r.status_code == 401, "个人数据接口不应对访客开放"
