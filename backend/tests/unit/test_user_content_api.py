"""用户内容模块单测：上传进独立暂存库、审核并入主库、分享可见性、免费导入检查点。"""
import pytest


BOOK = {
    "title": "我的英语笔记",
    "subtitle": "Unit 1",
    "units": [{
        "title": "Unit 1",
        "lessons": [{
            "title": "Lesson 1",
            "words": [{"en": "morning", "zh": "早晨", "phonetic": "ˈmɔːnɪŋ"}],
            "phrases": [], "sentences": [], "texts": []
        }]
    }]
}


async def make_user(client, username, role="user"):
    if role == "admin":
        return await client.make_admin_headers(username)
    r = await client.post("/api/v1/auth/register", json={
        "username": username, "password": "pw123456", "name": username, "role": role
    })
    assert r.status_code == 201, r.text
    token = r.json()["access_token"]
    return {"Authorization": "Bearer " + token}


@pytest.mark.asyncio
async def test_upload_goes_to_staging_not_main(client):
    """上传先进独立暂存库，状态 pending；主库教材列表不受影响。"""
    h = await make_user(client, "uploader")
    r = await client.post("/api/v1/user-content/submissions", json={
        "title": "我的英语笔记", "payload": BOOK, "agreement_version": "v1.0"
    }, headers=h)
    assert r.status_code == 201, r.text
    sub = r.json()["data"]
    assert sub["status"] == "pending"
    assert sub["agreement_version"] == "v1.0"

    # 主库教材不增加（上传者自己看到的是空）
    r = await client.get("/api/v1/textbooks", headers=h)
    assert r.status_code == 200
    assert not any(b["title"] == "我的英语笔记" for b in r.json())


@pytest.mark.asyncio
async def test_submit_requires_agreement(client):
    """未接受协议版本时拒绝上传。"""
    h = await make_user(client, "noagree")
    r = await client.post("/api/v1/user-content/submissions", json={
        "title": "教材", "payload": BOOK
    }, headers=h)
    assert r.status_code == 400
    assert "协议" in r.json()["error"]["message"]


@pytest.mark.asyncio
async def test_admin_approve_merges_into_main_and_creates_user_book(client):
    """管理员审核通过：payload 并入主库 textbooks，并建已发布的 user_books 记录。"""
    up = await make_user(client, "creator")
    admin = await make_user(client, "auditor", role="admin")
    sub = (await client.post("/api/v1/user-content/submissions", json={
        "title": "我的英语笔记", "payload": BOOK, "agreement_version": "v1.0"
    }, headers=up)).json()["data"]

    r = await client.post("/api/v1/user-content/submissions/%s/approve" % sub["id"], headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["status"] == "approved"

    # 主库教材已并入
    r = await client.get("/api/v1/textbooks", headers=admin)
    assert any(b["title"] == "我的英语笔记" for b in r.json())

    # 分享列表出现（公开、已发布）
    r = await client.get("/api/v1/user-content/shared", headers=up)
    assert r.status_code == 200
    items = r.json()["data"]["items"]
    assert any(x["title"] == "我的英语笔记" and x["price"] == 0 for x in items)


@pytest.mark.asyncio
async def test_reject_keeps_out_of_main(client):
    """审核驳回：不并入主库，分享列表看不到。"""
    up = await make_user(client, "rejected_user")
    admin = await make_user(client, "rejecter", role="admin")
    sub = (await client.post("/api/v1/user-content/submissions", json={
        "title": "被驳回的教材", "payload": BOOK, "agreement_version": "v1.0"
    }, headers=up)).json()["data"]

    r = await client.post("/api/v1/user-content/submissions/%s/reject" % sub["id"], headers=admin)
    assert r.status_code == 200
    r = await client.get("/api/v1/user-content/shared", headers=up)
    assert not any(x["title"] == "被驳回的教材" for x in r.json()["data"]["items"])


@pytest.mark.asyncio
async def test_private_book_hidden_from_others(client):
    """私有教材不出现在他人的分享列表；可见性字段可切换。"""
    up = await make_user(client, "private_owner")
    other = await make_user(client, "viewer")
    admin = await make_user(client, "priv_auditor", role="admin")
    sub = (await client.post("/api/v1/user-content/submissions", json={
        "title": "私有笔记", "payload": BOOK, "agreement_version": "v1.0"
    }, headers=up)).json()["data"]
    await client.post("/api/v1/user-content/submissions/%s/approve" % sub["id"], headers=admin)

    # 找到 user_book id 并设为 private
    mine = (await client.get("/api/v1/user-content/mine", headers=up)).json()["data"]["items"]
    ub = [x for x in mine if x["title"] == "私有笔记"][0]
    r = await client.patch("/api/v1/user-content/books/%s" % ub["id"], json={"visibility": "private"}, headers=up)
    assert r.status_code == 200

    shared = (await client.get("/api/v1/user-content/shared", headers=other)).json()["data"]["items"]
    assert not any(x["title"] == "私有笔记" for x in shared)


@pytest.mark.asyncio
async def test_import_checkpoint_allows_free_book(client):
    """共享教材导入走 AccessPolicy：price=0 时放行，返回可导入的教材 id。"""
    up = await make_user(client, "sharer")
    other = await make_user(client, "importer")
    admin = await make_user(client, "share_auditor", role="admin")
    sub = (await client.post("/api/v1/user-content/submissions", json={
        "title": "可分享教材", "payload": BOOK, "agreement_version": "v1.0"
    }, headers=up)).json()["data"]
    await client.post("/api/v1/user-content/submissions/%s/approve" % sub["id"], headers=admin)
    ub = [x for x in (await client.get("/api/v1/user-content/mine", headers=up)).json()["data"]["items"]
          if x["title"] == "可分享教材"][0]

    r = await client.post("/api/v1/user-content/books/%s/import" % ub["id"], headers=other)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["book_id"]


@pytest.mark.asyncio
async def test_report_contact_info(client):
    """举报联系方式接口返回邮箱与 QQ，无需登录。"""
    r = await client.get("/api/v1/user-content/report-contact")
    assert r.status_code == 200
    d = r.json()["data"]
    assert "@" in d["email"] and d["qq"]


@pytest.mark.asyncio
async def test_upload_visibility_is_recorded_and_inherited_on_approve(client):
    """上传时选择可见范围：暂存库记录，审核通过后 user_book 继承该值。"""
    up = await make_user(client, "vis_uploader")
    admin = await make_user(client, "vis_approver", role="admin")
    r = await client.post("/api/v1/user-content/submissions", json={
        "title": "私有投稿", "payload": BOOK, "agreement_version": "v1.0", "visibility": "private"
    }, headers=up)
    assert r.status_code == 201, r.text
    sub = r.json()["data"]
    assert sub["visibility"] == "private", "上传回执应带可见范围"

    r = await client.post("/api/v1/user-content/submissions/%s/approve" % sub["id"], headers=admin)
    assert r.status_code == 200, r.text
    mine = (await client.get("/api/v1/user-content/mine", headers=up)).json()["data"]["items"]
    ub = [x for x in mine if x["title"] == "私有投稿"][0]
    assert ub["visibility"] == "private", "审核建档应继承上传时选择的可见范围"


@pytest.mark.asyncio
async def test_public_upload_makes_main_textbook_visible_to_all_learners(client):
    """公有投稿审核入库后，主库教材标记全员可见，任意学员都能在教材库看到。"""
    up = await make_user(client, "pub_uploader")
    learner = await make_user(client, "pub_learner")
    other = await make_user(client, "pub_other")
    admin = await make_user(client, "pub_approver", role="admin")
    sub = (await client.post("/api/v1/user-content/submissions", json={
        "title": "公有投稿", "payload": BOOK, "agreement_version": "v1.0", "visibility": "public"
    }, headers=up)).json()["data"]
    r = await client.post("/api/v1/user-content/submissions/%s/approve" % sub["id"], headers=admin)
    assert r.status_code == 200, r.text

    # 任意学员都能在教材列表看到这本公有教材
    for who in (learner, other):
        r = await client.get("/api/v1/textbooks", headers=who)
        assert any(b["title"] == "公有投稿" for b in r.json()), "公有教材应对所有学员可见"


@pytest.mark.asyncio
async def test_admin_submission_history_and_payload_download(client):
    """管理端投稿审核：保留全部历史状态，并可下载投稿原文 JSON。"""
    up = await make_user(client, "history_uploader")
    admin = await make_user(client, "history_admin", role="admin")
    published = await client.post("/api/v1/user-content/submissions", json={
        "title": "待发布教材", "payload": BOOK, "agreement_version": "v1.0"
    }, headers=up)
    sub_id = published.json()["data"]["id"]
    await client.post(f"/api/v1/user-content/submissions/{sub_id}/approve", headers=admin)
    rejected = await client.post("/api/v1/user-content/submissions", json={
        "title": "被驳回教材", "payload": BOOK, "agreement_version": "v1.0"
    }, headers=up)
    rej_id = rejected.json()["data"]["id"]
    await client.post(f"/api/v1/user-content/submissions/{rej_id}/reject", headers=admin)

    # 历史列表含三种状态（pending/approved/rejected）
    r = await client.get("/api/v1/user-content/submissions/history", headers=admin)
    assert r.status_code == 200, r.text
    items = r.json()["data"]["items"]
    states = {i["title"]: i["status"] for i in items}
    assert states.get("待发布教材") == "approved"
    assert states.get("被驳回教材") == "rejected"

    # 非管理员不可查看历史
    r2 = await client.get("/api/v1/user-content/submissions/history", headers=up)
    assert r2.status_code in (401, 403)

    # 下载投稿原文：返回 payload 与附件名
    r3 = await client.get(f"/api/v1/user-content/submissions/{sub_id}/payload", headers=admin)
    assert r3.status_code == 200, r3.text
    data = r3.json()["data"]
    assert data["title"] == "待发布教材"
    assert data["payload"]["units"][0]["lessons"][0]["words"][0]["en"] == "morning"
    assert str(data["filename"]).endswith(".json")
