"""申请者视角单测：申请人能查看自己的访问申请状态，作者授权后状态更新。"""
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
    r = await client.post("/api/v1/textbooks", json={"title": title}, headers=admin_headers)
    assert r.status_code == 201, r.text
    book_id = r.json()["id"]
    row = (await db_session.execute(select(Textbook).where(Textbook.id == book_id))).scalar_one()
    row.created_by = author_id
    await db_session.commit()
    return book_id


@pytest.mark.asyncio
async def test_applicant_sees_own_request_status(client, db_session):
    """申请发出后，申请人可从「我的申请」看到 pending；作者授权后变 approved。"""
    admin = await make_user(client, "ap_admin", "admin")
    author = await make_user(client, "ap_author")
    applicant = await make_user(client, "applicant_a")
    other = await make_user(client, "applicant_b")
    book_id = await make_book(client, admin, author["id"], "申请者教材", db_session)
    await client.patch(f"/api/v1/textbooks/{book_id}", json={"visible_users": [author["id"]]}, headers=admin)

    sent = await client.post(
        f"/api/v1/textbooks/{book_id}/access-request",
        json={"reason": "课程需要"}, headers=applicant,
    )
    assert sent.status_code == 201, sent.text

    # 申请者能看到自己的申请：含教材名、作者名、状态
    mine = await client.get("/api/v1/textbooks/my-requests", headers=applicant)
    assert mine.status_code == 200, mine.text
    data = mine.json()
    item = next(i for i in data["items"] if i["textbook_id"] == book_id)
    assert item["status"] == "pending"
    assert item["book_title"] == "申请者教材"
    assert item["author_name"] == "ap_author"
    assert item["reviewed_at"] is None

    # 其他人看不到
    other_list = await client.get("/api/v1/textbooks/my-requests", headers=other)
    assert other_list.json()["items"] == []

    # 作者在消息页同意授权
    inbox = (await client.get("/api/v1/messages/inbox", headers=author)).json()
    req_id = inbox["items"][0]["id"]
    ok = await client.post(f"/api/v1/messages/{req_id}/authorize", headers=author)
    assert ok.status_code == 200, ok.text

    # 申请人再查：状态已变 approved，带审核时间，前端据此提示「已同意」
    after = (await client.get("/api/v1/textbooks/my-requests", headers=applicant)).json()
    item2 = next(i for i in after["items"] if i["textbook_id"] == book_id)
    assert item2["status"] == "approved"
    assert item2["reviewed_at"], item2


@pytest.mark.asyncio
async def test_applicant_my_requests_requires_login(client):
    """我的申请接口要求登录，访客不可访问。"""
    r = await client.get("/api/v1/textbooks/my-requests")
    assert r.status_code in (401, 403), r.text
