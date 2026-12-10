"""流量埋点：写入站点事件、admin 看板聚合（PV/UV/登录/新用户）。"""
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import SiteEvent

EVENT_PAGE_VIEW = "page_view"
EVENT_LOGIN = "login"
EVENT_REGISTER = "register"


class TrackingService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def record(
        self,
        event_type: str,
        visitor_id: str | None = None,
        user_id: str | None = None,
        path: str | None = None,
    ) -> None:
        """写一条事件。埋点失败不应影响主流程，调用方按需捕获。"""
        self.db.add(
            SiteEvent(
                event_type=event_type,
                visitor_id=(str(visitor_id)[:64] if visitor_id else None),
                user_id=user_id,
                path=(str(path)[:255] if path else None),
                created_at=datetime.now(timezone.utc).replace(tzinfo=None),
            )
        )
        await self.db.flush()

    @staticmethod
    def _day(value: datetime) -> str:
        if isinstance(value, datetime):
            return value.date().isoformat()
        return str(value)[:10]

    async def admin_traffic(self, days: int = 7) -> dict:
        events = list((await self.db.execute(select(SiteEvent))).scalars().all())
        today = date.today().isoformat()

        def bucket(rows):
            views = sum(1 for e in rows if e.event_type == EVENT_PAGE_VIEW)
            visitors = len({e.visitor_id for e in rows if e.event_type == EVENT_PAGE_VIEW and e.visitor_id})
            return {
                "views": views,
                "visitors": visitors,
                "logins": sum(1 for e in rows if e.event_type == EVENT_LOGIN),
                "registers": sum(1 for e in rows if e.event_type == EVENT_REGISTER),
            }

        today_rows = [e for e in events if self._day(e.created_at) == today]
        trend = []
        for offset in range(days - 1, -1, -1):
            key = (date.today() - timedelta(days=offset)).isoformat()
            row = bucket([e for e in events if self._day(e.created_at) == key])
            row.update(date=key, label=key[5:].replace("-", "/"))
            trend.append(row)

        return {
            "today": bucket(today_rows),
            "total": bucket(events),
            "trend": trend,
            "days": days,
        }
