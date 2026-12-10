"""撤销授权后，学员本地「我的教材」云端 ID 列表必须同步剔除无权教材。"""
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
async def test_hidden_book_id_filtered_from_imported_books(client):
    """服务端存在但未授权的教材 ID 从 imported_books 剔除，本地教材 ID 保留。"""
    manager = await make_user(client, "ibvisadmin1", "admin")
    learner = await make_user(client, "ibvislearner1", "user")
    book_id = await create_book(client, manager, "隐藏教材")
    local_id = "local_imported_book_from_json"

    h = {"Authorization": "Bearer " + learner["Authorization"].split(" ")[1]}
    r = await client.put(
        "/api/v1/me/imported-books", json={"book_ids": [book_id, local_id]}, headers=h
    )
    assert r.status_code == 200, r.text

    r = await client.get("/api/v1/me/imported-books", headers=h)
    ids = r.json()["data"]["book_ids"]
    assert book_id not in ids, "无权教材 ID 不应再下发给学员"
    assert local_id in ids, "本地教材 ID 必须保留"

    r = await client.get("/api/v1/auth/me", headers=h)
    ids = r.json()["imported_books"]
    assert book_id not in ids, "auth/me 也必须过滤无权教材 ID"
    assert local_id in ids


@pytest.mark.asyncio
async def test_authorized_book_id_kept_in_imported_books(client):
    """已授权的教材 ID 保留在 imported_books。"""
    manager = await make_user(client, "ibvisadmin2", "admin")
    learner = await make_user(client, "ibvislearner2", "user")
    book_id = await create_book(client, manager, "授权教材")
    await client.patch(
        f"/api/v1/textbooks/{book_id}",
        json={"visible_users": [learner["id"]]},
        headers=manager,
    )

    h = {"Authorization": "Bearer " + learner["Authorization"].split(" ")[1]}
    await client.put("/api/v1/me/imported-books", json={"book_ids": [book_id]}, headers=h)

    r = await client.get("/api/v1/me/imported-books", headers=h)
    assert book_id in r.json()["data"]["book_ids"]


@pytest.mark.asyncio
async def test_admin_imported_books_not_filtered(client):
    """管理员不受授权过滤影响，服务端教材 ID 全部保留。"""
    manager = await make_user(client, "ibvisadmin3", "admin")
    book_id = await create_book(client, manager, "管理员教材")
    h = {"Authorization": "Bearer " + manager["Authorization"].split(" ")[1]}
    await client.put("/api/v1/me/imported-books", json={"book_ids": [book_id]}, headers=h)

    r = await client.get("/api/v1/me/imported-books", headers=h)
    assert book_id in r.json()["data"]["book_ids"]
