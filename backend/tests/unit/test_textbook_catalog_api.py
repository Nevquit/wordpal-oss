"""教材目录单测：列表展示全部教材并标注 owner/公私/可访问，学员申请访问，管理员审批授权。"""
import pytest
from sqlalchemy import select

from app.models import Textbook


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
async def test_catalog_lists_all_books_with_owner_visibility_access(client):
    """目录接口返回全部教材：管理员建的标官方，用户投稿标具体 owner；公私有标记 + 当前用户可否访问。"""
    admin = await make_user(client, "cat_admin", "admin")
    alice = await make_user(client, "cat_alice", "user")
    bob = await make_user(client, "cat_bob", "user")
    official = await create_book(client, admin, "官方教材")
    private = await create_book(client, admin, "私有教材")
    # 官方教材全员可见；私有教材仅授权 alice
    await client.patch(f"/api/v1/textbooks/{official}", json={"visible_users": ["*"]}, headers=admin)
    await client.patch(f"/api/v1/textbooks/{private}", json={"visible_users": [alice["id"]]}, headers=admin)

    r = await client.get("/api/v1/textbooks/catalog", headers=bob)
    assert r.status_code == 200, r.text
    rows = {b["title"]: b for b in r.json()}
    assert set(rows) >= {"官方教材", "私有教材"}, "目录应展示全部教材（含未授权的）"
    assert rows["官方教材"]["visibility"] == "public", "全员可见应标 public"
    assert rows["官方教材"]["accessible"] is True
    assert rows["私有教材"]["visibility"] == "private", "白名单教材应标 private"
    assert rows["私有教材"]["accessible"] is False, "未授权学员不可访问私有教材"
    assert rows["官方教材"]["owner_label"] == "官方", "管理员建的教材标官方"


@pytest.mark.asyncio
async def test_student_requests_access_and_admin_approves(client, db_session):
    """学员对私有教材申请访问，管理员审批后该学员获得授权。"""
    admin = await make_user(client, "req_admin", "admin")
    author = await make_user(client, "req_author", "user")
    alice = await make_user(client, "req_alice", "user")
    book_id = await create_book(client, admin, "申请教材")
    # 模拟用户投稿：作者设为普通用户（官方教材不接受申请）
    row = (await db_session.execute(select(Textbook).where(Textbook.id == book_id))).scalar_one()
    row.created_by = author["id"]
    await db_session.commit()

    r = await client.post(
        f"/api/v1/textbooks/{book_id}/access-request",
        json={"reason": "课程需要"}, headers=alice,
    )
    assert r.status_code == 201, r.text
    req_id = r.json()["id"]

    r = await client.get("/api/v1/textbooks/access-requests", headers=admin)
    assert r.status_code == 200, r.text
    row = next(x for x in r.json() if x["id"] == req_id)
    assert row["status"] == "pending" and row["user_id"] == alice["id"]

    r = await client.post(f"/api/v1/textbooks/access-requests/{req_id}/approve", headers=admin)
    assert r.status_code == 200, r.text

    r = await client.get(f"/api/v1/textbooks/{book_id}", headers=alice)
    assert r.status_code == 200, "审批后学员应能访问教材详情"


@pytest.mark.asyncio
async def test_catalog_owner_label_from_uploader(client):
    """用户投稿入库的教材，目录里 owner_label 显示上传者名而非官方。"""
    from tests.unit.test_user_content_api import BOOK, make_user as uc_make_user

    up = await uc_make_user(client, "cat_uploader")
    admin = await make_user(client, "cat_approver", "admin")
    sub = (await client.post("/api/v1/user-content/submissions", json={
        "title": "用户投稿教材", "payload": BOOK, "agreement_version": "v1.0", "visibility": "private"
    }, headers=up)).json()["data"]
    await client.post(f"/api/v1/user-content/submissions/{sub['id']}/approve", headers=admin)

    r = await client.get("/api/v1/textbooks/catalog", headers=admin)
    row = next(b for b in r.json() if b["title"] == "用户投稿教材")
    assert row["owner_label"] == "cat_uploader", "用户投稿的 owner 应是上传者"


@pytest.mark.asyncio
async def test_admin_book_list_has_source_and_viewer_names(client):
    """管理端看板数据源：/textbooks 返回教材来源（官方/用户）与可见学员的真实姓名映射。"""
    admin = await make_user(client, "dash_admin", "admin")
    alice = await make_user(client, "dash_alice", "user")
    book = await create_book(client, admin, "来源教材")
    await client.patch(f"/api/v1/textbooks/{book}", json={"visible_users": [alice["id"]]}, headers=admin)

    r = await client.get("/api/v1/textbooks", headers=admin)
    assert r.status_code == 200, r.text
    row = next(b for b in r.json() if b["id"] == book)
    assert row["owner_label"] == "官方", "管理员建的教材来源标官方"
    assert row["visible_user_names"].get(alice["id"]) == "dash_alice", "可见学员 ID 应映射为真实姓名"

    # 全员可见用 * 标记
    public_book = await create_book(client, admin, "全员教材")
    await client.patch(f"/api/v1/textbooks/{public_book}", json={"visible_users": ["*"]}, headers=admin)
    r = await client.get("/api/v1/textbooks", headers=admin)
    pub = next(b for b in r.json() if b["id"] == public_book)
    assert "*" in pub["visible_user_names"], "全员可见应在姓名映射里保留 * 标记"


@pytest.mark.asyncio
async def test_owner_label_not_official_for_missing_user(client, db_session):
    """来源核对：created_by 指向已注销用户时不能误标为官方。"""
    admin = await make_user(client, "src_admin", "admin")
    book = await create_book(client, admin, "孤儿教材")
    # 直接把 created_by 改成一个不存在的用户 ID（模拟用户注销/历史数据）
    row = (await db_session.execute(select(Textbook).where(Textbook.id == book))).scalar_one()
    row.created_by = "ghost-user-id"
    await db_session.commit()

    r = await client.get("/api/v1/textbooks", headers=admin)
    assert r.status_code == 200, r.text
    item = next(b for b in r.json() if b["id"] == book)
    assert item["owner_label"] != "官方", "已注销用户投稿的教材不应标为官方"
    assert "注销" in item["owner_label"] or item["owner_label"] == "ghost-user-id"


@pytest.mark.asyncio
async def test_owner_label_null_created_by_is_official(client, db_session):
    """created_by 为空（管理员/官方导入）时才标官方。"""
    admin = await make_user(client, "src_admin2", "admin")
    book = await create_book(client, admin, "官方教材")
    row = (await db_session.execute(select(Textbook).where(Textbook.id == book))).scalar_one()
    row.created_by = None
    await db_session.commit()

    r = await client.get("/api/v1/textbooks", headers=admin)
    item = next(b for b in r.json() if b["id"] == book)
    assert item["owner_label"] == "官方"
