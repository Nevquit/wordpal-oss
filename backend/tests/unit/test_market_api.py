"""站外学习市场单测：公开分组读取、admin 增删、预置示例数据。"""
import pytest
from sqlalchemy import select, text

from app.models import ExternalLink


async def seed_default_links(db_session):
    """模拟迁移预置数据（测试库用 create_all 建表，不跑迁移）。"""
    db_session.add_all([
        ExternalLink(subject="英语", title="新概念英语在线课文", url="https://nce.ichochy.com/",
                     description="新概念英语课文与音频在线学习"),
        ExternalLink(subject="历史", title="中国历史疆域地图", url="https://deanchen.me/jiangshan-map/?year=121&lang=zh",
                     description="按年份查看历史疆域变迁"),
    ])
    await db_session.commit()


@pytest.mark.asyncio
async def test_market_public_grouped_read(client, db_session):
    """匿名可读，按学科分组；只暴露公开字段。"""
    await seed_default_links(db_session)
    r = await client.get("/api/v1/market")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["ok"] is True
    groups = data["data"]["groups"]
    by_subject = {g["subject"]: [i["title"] for i in g["items"]] for g in groups}

    assert "英语" in by_subject
    assert any("新概念" in t for t in by_subject["英语"])
    assert "历史" in by_subject
    assert any("江山" in t or "地图" in t for t in by_subject["历史"])

    item = groups[0]["items"][0]
    assert set(item.keys()) >= {"id", "title", "subject", "url", "description"}
    assert item["url"].startswith("https://")


@pytest.mark.asyncio
async def test_market_admin_add_and_delete(client):
    """仅 admin 可增删；普通用户与匿名被拒绝。"""
    anon_post = await client.post(
        "/api/v1/market",
        json={"subject": "测试", "title": "X", "url": "https://example.com", "description": "d"},
    )
    assert anon_post.status_code in (401, 403)

    r = await client.post(
        "/api/v1/auth/register",
        json={"username": "market_user", "password": "pw1234", "name": "market_user"},
    )
    assert r.status_code == 201, r.text
    user_headers = {"Authorization": "Bearer " + r.json()["access_token"]}
    user_post = await client.post(
        "/api/v1/market",
        json={"subject": "测试", "title": "X", "url": "https://example.com"},
        headers=user_headers,
    )
    assert user_post.status_code in (401, 403)

    admin = await client.make_admin_headers("market_admin")
    created = await client.post(
        "/api/v1/market",
        json={
            "subject": "生物",
            "title": "细胞图谱",
            "url": "https://example.org/cells",
            "description": "交互学习",
        },
        headers=admin,
    )
    assert created.status_code == 201, created.text
    item_id = created.json()["data"]["id"]

    listed = await client.get("/api/v1/market")
    titles = [i["title"] for g in listed.json()["data"]["groups"] for i in g["items"]]
    assert "细胞图谱" in titles

    deleted = await client.delete("/api/v1/market/" + item_id, headers=admin)
    assert deleted.status_code == 200, deleted.text
    listed2 = await client.get("/api/v1/market")
    titles2 = [i["title"] for g in listed2.json()["data"]["groups"] for i in g["items"]]
    assert "细胞图谱" not in titles2


def test_migration_seeds_two_starter_links():
    """迁移文件必须预置用户指定的两条示例链接（线上 create_all 不跑迁移，靠部署时 upgrade）。"""
    import pathlib

    mig_dir = pathlib.Path(__file__).resolve().parents[2] / "app" / "db" / "migrations" / "versions"
    mig_text = "".join(p.read_text(encoding="utf-8") for p in mig_dir.glob("*external_links*.py"))
    assert "nce.ichochy.com" in mig_text
    assert "deanchen.me/jiangshan-map" in mig_text
    assert "down_revision" in mig_text


@pytest.mark.asyncio
async def test_market_rejects_bad_url(client):
    """只允许 http(s) 外链，防止 javascript: 注入。"""
    admin = await client.make_admin_headers("market_admin2")
    bad = await client.post(
        "/api/v1/market",
        json={"subject": "测试", "title": "X", "url": "javascript:alert(1)"},
        headers=admin,
    )
    assert bad.status_code == 422, bad.text
