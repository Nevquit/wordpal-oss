"""教材可见授权的单测：默认仅管理员可见，授权学员后学员可见，学员不可自行改授权。"""
import pytest


async def make_user(client, username, role="user"):
    if role == "admin":
        info = await client.seed_admin(username)
        headers = (await client.make_admin_headers(username))["Authorization"]
        return {"Authorization": headers, "id": info["id"]}
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "pw1234", "name": username, "role": role},
    )
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"], "id": r.json()["user_id"]}


async def create_book(client, headers, title):
    r = await client.post("/api/v1/textbooks", json={"title": title}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


@pytest.mark.asyncio
async def test_new_book_hidden_by_default(client):
    manager = await make_user(client, "visadmin1", "admin")
    learner = await make_user(client, "vislearner1", "user")
    book_id = await create_book(client, manager, "默认隐藏教材")

    r = await client.get("/api/v1/textbooks", headers=learner)
    assert all(b["id"] != book_id for b in r.json()), "默认应仅管理员可见"

    r = await client.get("/api/v1/textbooks", headers=manager)
    row = next(b for b in r.json() if b["id"] == book_id)
    assert row.get("visible_users") == [], "默认授权列表应为空"


@pytest.mark.asyncio
async def test_authorized_learner_can_see_book(client):
    manager = await make_user(client, "visadmin2", "admin")
    alice = await make_user(client, "visalice", "user")
    bob = await make_user(client, "visbob", "user")
    book_id = await create_book(client, manager, "授权教材")

    r = await client.patch(
        f"/api/v1/textbooks/{book_id}",
        json={"visible_users": [alice["id"]]},
        headers=manager,
    )
    assert r.status_code == 200, r.text

    r = await client.get("/api/v1/textbooks", headers=alice)
    assert any(b["id"] == book_id for b in r.json()), "被授权学员应看到教材"

    r = await client.get("/api/v1/textbooks", headers=bob)
    assert all(b["id"] != book_id for b in r.json()), "未被授权学员不应看到教材"

    r = await client.get("/api/v1/textbooks", headers=manager)
    row = next(b for b in r.json() if b["id"] == book_id)
    assert row.get("visible_users") == [alice["id"]]


@pytest.mark.asyncio
async def test_hidden_book_tree_blocked_for_unauthorized(client):
    manager = await make_user(client, "visadmin3", "admin")
    alice = await make_user(client, "visalice3", "user")
    bob = await make_user(client, "visbob3", "user")
    book_id = await create_book(client, manager, "树权限教材")

    await client.patch(
        f"/api/v1/textbooks/{book_id}", json={"visible_users": [alice["id"]]}, headers=manager
    )

    r = await client.get(f"/api/v1/textbooks/{book_id}/tree", headers=bob)
    assert r.status_code in (403, 404), "未授权学员不应读到教材树"
    r = await client.get(f"/api/v1/textbooks/{book_id}/tree", headers=alice)
    assert r.status_code == 200, "授权学员应能读到教材树"
    r = await client.get(f"/api/v1/textbooks/{book_id}/tree", headers=manager)
    assert r.status_code == 200, "管理员始终可读"


@pytest.mark.asyncio
async def test_subresources_blocked_for_unauthorized(client):
    manager = await make_user(client, "visadmin5", "admin")
    alice = await make_user(client, "visalice5", "user")
    book_id = await create_book(client, manager, "子资源权限教材")
    u = await client.post(f"/api/v1/textbooks/{book_id}/units", json={"title": "U1"}, headers=manager)
    unit_id = u.json()["id"]
    l = await client.post(f"/api/v1/textbooks/units/{unit_id}/lessons", json={"title": "L1"}, headers=manager)
    lesson_id = l.json()["id"]

    for path in (f"/api/v1/textbooks/{book_id}/units",
                 f"/api/v1/textbooks/units/{unit_id}/lessons",
                 f"/api/v1/textbooks/lessons/{lesson_id}/items"):
        r = await client.get(path, headers=alice)
        assert r.status_code in (403, 404), f"未授权学员不应读到 {path}"

    await client.patch(
        f"/api/v1/textbooks/{book_id}", json={"visible_users": [alice["id"]]}, headers=manager
    )
    r = await client.get(f"/api/v1/textbooks/lessons/{lesson_id}/items", headers=alice)
    assert r.status_code == 200, "授权学员应能读到子资源"


@pytest.mark.asyncio
async def test_admin_can_revoke_and_learner_cannot_toggle(client):
    manager = await make_user(client, "visadmin4", "admin")
    alice = await make_user(client, "visalice4", "user")
    book_id = await create_book(client, manager, "撤销授权教材")

    await client.patch(
        f"/api/v1/textbooks/{book_id}", json={"visible_users": [alice["id"]]}, headers=manager
    )
    r = await client.patch(f"/api/v1/textbooks/{book_id}", json={"visible_users": []}, headers=manager)
    assert r.status_code == 200, r.text
    r = await client.get("/api/v1/textbooks", headers=alice)
    assert all(b["id"] != book_id for b in r.json()), "撤销后学员不可见"

    r = await client.patch(
        f"/api/v1/textbooks/{book_id}", json={"visible_users": [alice["id"]]}, headers=alice
    )
    assert r.status_code == 403, "学员不可自行修改授权"
