"""交流模块单测：申请发给教材作者、作者收件箱、已读、授权闭环。"""
import pytest
from sqlalchemy import select

from app.models import AccessRequest, Textbook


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


async def make_book(client, admin_headers, author_id, title, db_session):
    """模拟用户投稿通过：admin 建教材后把 created_by 指向作者。"""
    r = await client.post("/api/v1/textbooks", json={"title": title}, headers=admin_headers)
    assert r.status_code == 201, r.text
    book_id = r.json()["id"]
    row = (await db_session.execute(select(Textbook).where(Textbook.id == book_id))).scalar_one()
    row.created_by = author_id
    await db_session.commit()
    return book_id


@pytest.mark.asyncio
async def test_application_goes_to_author_inbox(client, db_session):
    """学员申请私有教材 → 消息进入作者收件箱，含申请人姓名、理由、未读。"""
    admin = await make_user(client, "msg_admin", "admin")
    author = await make_user(client, "msg_author")
    applicant = await make_user(client, "msg_applicant")
    book_id = await make_book(client, admin, author["id"], "作者教材", db_session)
    await client.patch(f"/api/v1/textbooks/{book_id}", json={"visible_users": [author["id"]]}, headers=admin)

    sent = await client.post(
        f"/api/v1/textbooks/{book_id}/access-request",
        json={"reason": "想学习这本教材"}, headers=applicant,
    )
    assert sent.status_code == 201, sent.text

    inbox = await client.get("/api/v1/messages/inbox", headers=author)
    assert inbox.status_code == 200, inbox.text
    data = inbox.json()
    assert data["unread"] == 1
    item = data["items"][0]
    assert item["book_title"] == "作者教材"
    assert item["sender_name"] == "msg_applicant"
    assert item["reason"] == "想学习这本教材"
    assert item["is_read"] is False

    # 申请人自己看不到这条（单向：只发给作者）
    own = await client.get("/api/v1/messages/inbox", headers=applicant)
    assert own.json()["items"] == []


@pytest.mark.asyncio
async def test_official_book_cannot_send_request(client, db_session):
    """官方教材（created_by 为空）不接受访问申请。"""
    admin = await make_user(client, "msg_admin2", "admin")
    user = await make_user(client, "msg_user2")
    r = await client.post("/api/v1/textbooks", json={"title": "官方教材"}, headers=admin)
    book_id = r.json()["id"]
    await client.patch(f"/api/v1/textbooks/{book_id}", json={"visible_users": [admin["id"]]}, headers=admin)

    sent = await client.post(
        f"/api/v1/textbooks/{book_id}/access-request",
        json={"reason": "申请"}, headers=user,
    )
    assert sent.status_code in (400, 422), sent.text


@pytest.mark.asyncio
async def test_read_and_authorize_flow(client, db_session):
    """作者标已读并同意授权 → 申请人进入 visible_users，消息状态变 approved。"""
    admin = await make_user(client, "admin2", "admin")
    author = await make_user(client, "author2")
    applicant = await make_user(client, "applicant2")
    book_id = await make_book(client, admin, author["id"], "授权教材", db_session)
    await client.patch(f"/api/v1/textbooks/{book_id}", json={"visible_users": [author["id"]]}, headers=admin)
    await client.post(f"/api/v1/textbooks/{book_id}/access-request", json={"reason": "请授权"}, headers=applicant)

    inbox = (await client.get("/api/v1/messages/inbox", headers=author)).json()
    msg_id = inbox["items"][0]["id"]

    read = await client.post(f"/api/v1/messages/{msg_id}/read", headers=author)
    assert read.status_code == 200, read.text
    after = (await client.get("/api/v1/messages/inbox", headers=author)).json()
    assert after["unread"] == 0
    assert after["items"][0]["is_read"] is True

    authz = await client.post(f"/api/v1/messages/{msg_id}/authorize", headers=author)
    assert authz.status_code == 200, authz.text

    book = (await db_session.execute(select(Textbook).where(Textbook.id == book_id))).scalar_one()
    assert applicant["id"] in (book.visible_users or [])
    row = (await db_session.execute(select(AccessRequest).where(AccessRequest.id == msg_id))).scalar_one()
    assert row.status == "approved"

    # 非作者不能授权
    other = await make_user(client, "other2")
    await client.post(f"/api/v1/textbooks/{book_id}/access-request", json={"reason": "x"}, headers=other)
    inbox2 = (await client.get("/api/v1/messages/inbox", headers=author)).json()
    other_msg = next(i for i in inbox2["items"] if i["sender_name"] == "other2")
    bad = await client.post(f"/api/v1/messages/{other_msg['id']}/authorize", headers=other)
    assert bad.status_code in (401, 403), bad.text


@pytest.mark.asyncio
async def test_read_all(client, db_session):
    """作者一键全部标已读。"""
    admin = await make_user(client, "admin3", "admin")
    author = await make_user(client, "author3")
    a1 = await make_user(client, "applicant3a")
    a2 = await make_user(client, "applicant3b")
    book_id = await make_book(client, admin, author["id"], "批量教材", db_session)
    await client.patch(f"/api/v1/textbooks/{book_id}", json={"visible_users": [author["id"]]}, headers=admin)
    for h in (a1, a2):
        await client.post(f"/api/v1/textbooks/{book_id}/access-request", json={"reason": "x"}, headers=h)
    assert (await client.get("/api/v1/messages/inbox", headers=author)).json()["unread"] == 2

    r = await client.post("/api/v1/messages/read-all", headers=author)
    assert r.status_code == 200, r.text
    data = (await client.get("/api/v1/messages/inbox", headers=author)).json()
    assert data["unread"] == 0
    assert all(i["is_read"] for i in data["items"])
