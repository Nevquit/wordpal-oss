"""站外学习市场：公开分组读取、admin 增删。"""
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models import ExternalLink
from app.schemas.market import LinkIn


class MarketService:
    def __init__(self, db: AsyncSession):
        self.db = db

    @staticmethod
    def _to_out(item: ExternalLink) -> dict:
        return {
            "id": item.id,
            "subject": item.subject,
            "title": item.title,
            "url": item.url,
            "description": item.description or "",
        }

    async def grouped(self) -> dict:
        items = list((await self.db.execute(select(ExternalLink).order_by(ExternalLink.created_at))).scalars().all())
        groups = []
        index = {}
        for item in items:
            key = item.subject
            if key not in index:
                index[key] = len(groups)
                groups.append({"subject": key, "items": []})
            groups[index[key]]["items"].append(self._to_out(item))
        return {"groups": groups, "total": len(items)}

    async def add(self, data: LinkIn) -> dict:
        item = ExternalLink(
            subject=data.subject, title=data.title, url=data.url, description=data.description or ""
        )
        self.db.add(item)
        await self.db.flush()
        return self._to_out(item)

    async def delete(self, link_id: str) -> None:
        item = await self.db.get(ExternalLink, link_id)
        if not item:
            raise NotFoundError("外链不存在")
        await self.db.delete(item)
        await self.db.flush()
