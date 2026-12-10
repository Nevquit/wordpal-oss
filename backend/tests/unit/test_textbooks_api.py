"""教材层级 API 与导入的单测。"""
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
async def test_full_hierarchy_crud(client):
    manager = await make_user(client, "tbmanager", "admin")

    r = await client.post("/api/v1/textbooks", json={"title": "英语教材A"}, headers=manager)
    assert r.status_code == 201, r.text
    book_id = r.json()["id"]

    r = await client.post(
        f"/api/v1/textbooks/{book_id}/units", json={"title": "Unit 1", "position": 0}, headers=manager
    )
    assert r.status_code == 201, r.text
    unit_id = r.json()["id"]

    r = await client.post(
        f"/api/v1/textbooks/units/{unit_id}/lessons", json={"title": "Lesson 1"}, headers=manager
    )
    assert r.status_code == 201, r.text
    lesson_id = r.json()["id"]

    # 中文类型别名应归一化为英文
    r = await client.post(
        f"/api/v1/textbooks/lessons/{lesson_id}/items",
        json={"type": "单词", "en": "apple", "zh": "苹果", "phonetic": "/ˈæpl/"},
        headers=manager,
    )
    assert r.status_code == 201, r.text
    assert r.json()["type"] == "word"
    item_id = r.json()["id"]

    r = await client.get(f"/api/v1/textbooks/lessons/{lesson_id}/items", headers=manager)
    assert r.status_code == 200
    assert any(i["id"] == item_id for i in r.json())

    # 树形结构
    r = await client.get(f"/api/v1/textbooks/{book_id}/tree", headers=manager)
    assert r.status_code == 200
    tree = r.json()
    assert tree["units"][0]["lessons"][0]["words"][0]["en"] == "apple"

    # 修改与删除
    r = await client.patch(f"/api/v1/textbooks/items/{item_id}", json={"zh": "苹果（修改）"}, headers=manager)
    assert r.status_code == 200
    assert r.json()["zh"] == "苹果（修改）"

    r = await client.delete(f"/api/v1/textbooks/items/{item_id}", headers=manager)
    assert r.status_code == 200
    r = await client.delete(f"/api/v1/textbooks/lessons/{lesson_id}", headers=manager)
    assert r.status_code == 200
    r = await client.delete(f"/api/v1/textbooks/units/{unit_id}", headers=manager)
    assert r.status_code == 200
    r = await client.delete(f"/api/v1/textbooks/{book_id}", headers=manager)
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_user_can_read_but_not_write(client):
    learner = await make_user(client, "tbstu", "user")
    manager = await make_user(client, "tbtea2", "admin")
    r = await client.post("/api/v1/textbooks", json={"title": "共享教材"}, headers=manager)
    book_id = r.json()["id"]

    # 新模型：默认仅管理员可见，授权后学员可读但不可写
    r = await client.get("/api/v1/textbooks", headers=learner)
    assert r.status_code == 200
    assert all(b["id"] != book_id for b in r.json())

    me = await client.get("/api/v1/auth/me", headers=learner)
    learner_id = me.json()["id"]
    r = await client.patch(f"/api/v1/textbooks/{book_id}", json={"visible_users": [learner_id]}, headers=manager)
    assert r.status_code == 200
    r = await client.get("/api/v1/textbooks", headers=learner)
    assert any(b["id"] == book_id for b in r.json())

    r = await client.post("/api/v1/textbooks", json={"title": "不允许"}, headers=learner)
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_import_append_and_replace(client):
    manager = await make_user(client, "importmanager", "admin")
    pack = {
        "name": "测试教材包",
        "mode": "append",
        "books": [
            {
                "title": "导入教材A",
                "units": [
                    {
                        "title": "Unit 1",
                        "lessons": [
                            {
                                "title": "Lesson 1",
                                "words": [{"en": "morning", "zh": "早晨"}],
                                "phrases": [{"en": "get up", "zh": "起床"}],
                                "sentences": [{"en": "I get up early.", "zh": "我早起。"}],
                                "texts": [
                                    {
                                        "title": "My Morning",
                                        "paragraphs": [{"en": "I get up at six.", "zh": "我六点起床。"}],
                                    }
                                ],
                            }
                        ],
                    }
                ],
            }
        ],
    }
    r = await client.post("/api/v1/textbooks/import", json=pack, headers=manager)
    assert r.status_code == 200, r.text
    stats = r.json()["data"]
    assert stats["books"] == 1 and stats["units"] == 1 and stats["lessons"] == 1
    assert stats["items"] == 4  # word + phrase + sentence + 1 段课文

    r = await client.get("/api/v1/textbooks", headers=manager)
    books = r.json()
    assert any(b["title"] == "导入教材A" for b in books)

    # 替换为另一本
    pack2 = {
        "name": "替换包",
        "mode": "replace",
        "books": [{"title": "替换教材B", "units": []}],
    }
    r = await client.post("/api/v1/textbooks/import", json=pack2, headers=manager)
    assert r.status_code == 200
    r = await client.get("/api/v1/textbooks", headers=manager)
    titles = [b["title"] for b in r.json()]
    assert "导入教材A" not in titles and "替换教材B" in titles


@pytest.mark.asyncio
async def test_invalid_type_rejected(client):
    manager = await make_user(client, "badtype", "admin")
    r = await client.post("/api/v1/textbooks", json={"title": "T"}, headers=manager)
    bid = r.json()["id"]
    r = await client.post(f"/api/v1/textbooks/{bid}/units", json={"title": "U"}, headers=manager)
    uid = r.json()["id"]
    r = await client.post(f"/api/v1/textbooks/units/{uid}/lessons", json={"title": "L"}, headers=manager)
    lid = r.json()["id"]
    r = await client.post(
        f"/api/v1/textbooks/lessons/{lid}/items",
        json={"type": "unknown", "en": "x"},
        headers=manager,
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"
