"""导入台对接验证：导入台解析后的 books 结构能被 import 接口正确入库并回读。"""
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


# 与 admin/importer.js normalizeBook 输出、以及 data/..._导入台版.json 一致的结构
SAMPLE_BOOKS = [{
    "id": "bk_sample", "title": "英语七上", "subtitle": "外研版", "description": "测试",
    "units": [{
        "id": "unit_starter", "title": "Starter", "lessons": [{
            "id": "lesson_starter", "title": "Starter",
            "words": [{"id": "w1", "en": "hello", "zh": "你好", "phonetic": "/həˈləʊ/", "example": "Hello!"}],
            "phrases": [{"id": "p1", "en": "good morning", "zh": "早上好", "example": "Good morning!"}],
            "sentences": [{"id": "s1", "en": "I am fine.", "zh": "我很好。"}],
            "texts": [{
                "id": "t1", "title": "My lesson",
                "paragraphs": [{"en": "Hello, I am Lily.", "zh": "你好，我是莉莉。"},
                               {"en": "Nice to meet you.", "zh": "很高兴认识你。"}]
            }]
        }]
    }]
}]


@pytest.mark.asyncio
async def test_admin_can_import_books(client):
    admin = await make_user(client, "impadmin", "admin")
    r = await client.post(
        "/api/v1/textbooks/import",
        json={"name": "导入台入库", "books": SAMPLE_BOOKS, "mode": "append"},
        headers=admin,
    )
    assert r.status_code == 200, r.text
    stats = r.json()["data"]
    assert stats["books"] == 1
    assert stats["units"] == 1
    assert stats["lessons"] == 1
    assert stats["items"] == 5  # 1 单词 + 1 短语 + 1 句子 + 2 课文段落


@pytest.mark.asyncio
async def test_imported_text_paragraphs_roundtrip(client):
    admin = await make_user(client, "impadmin2", "admin")
    r = await client.post(
        "/api/v1/textbooks/import",
        json={"books": SAMPLE_BOOKS, "mode": "append"},
        headers=admin,
    )
    assert r.status_code == 200, r.text
    books = (await client.get("/api/v1/textbooks", headers=admin)).json()
    assert len(books) == 1
    tree = (await client.get(f"/api/v1/textbooks/{books[0]['id']}/tree", headers=admin)).json()
    lesson = tree["units"][0]["lessons"][0]
    words = [(i["en"], i["phonetic"]) for i in lesson["words"]]
    assert ("hello", "/həˈləʊ/") in words
    texts = lesson["texts"]
    assert len(texts) == 1
    assert len(texts[0]["paragraphs"]) == 2
    assert texts[0]["paragraphs"][0]["en"] == "Hello, I am Lily."


@pytest.mark.asyncio
async def test_non_admin_cannot_import(client):
    user = await make_user(client, "impuser", "user")
    r = await client.post(
        "/api/v1/textbooks/import",
        json={"books": SAMPLE_BOOKS, "mode": "append"},
        headers=user,
    )
    assert r.status_code == 403, r.text


@pytest.mark.asyncio
async def test_replace_mode_removes_old_books(client):
    admin = await make_user(client, "impadmin3", "admin")
    await client.post(
        "/api/v1/textbooks/import", json={"books": SAMPLE_BOOKS, "mode": "append"}, headers=admin
    )
    r = await client.post(
        "/api/v1/textbooks/import", json={"books": SAMPLE_BOOKS, "mode": "replace"}, headers=admin
    )
    assert r.status_code == 200, r.text
    books = (await client.get("/api/v1/textbooks", headers=admin)).json()
    assert len(books) == 1  # replace 后只剩一套
