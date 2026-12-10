"""统一事件信封写入：业务只调用 emit，不直接操作 Outbox 表。"""
import uuid
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Outbox


class EventEmitter:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def emit(
        self,
        event_type: str,
        user_id: str,
        data: dict | None = None,
        target: str = "pet",
        source: str = "learning",
    ) -> dict:
        """写入一条待投递事件，返回统一格式的事件信封。"""
        event = {
            "id": "evt_" + str(uuid.uuid4()),
            "type": event_type,
            "userId": user_id,
            "at": datetime.now(timezone.utc).isoformat(),
            "source": source,
            "data": data or {},
        }
        self.db.add(
            Outbox(
                event_type=event_type,
                payload=event,
                target=target,
                status="pending",
                attempts=0,
            )
        )
        await self.db.flush()
        return event
