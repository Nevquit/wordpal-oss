"""流量埋点：匿名访问上报。"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.schemas.common import OkResponse
from app.schemas.tracking import TrackIn
from app.services import TrackingService

router = APIRouter(prefix="/track", tags=["tracking"])


@router.post("", response_model=OkResponse)
async def track(data: TrackIn, db: AsyncSession = Depends(get_db)):
    """匿名可调用：记录一条 page_view 事件；埋点失败不影响浏览。"""
    await TrackingService(db).record(data.event, visitor_id=data.visitor_id, path=data.path)
    return OkResponse()
