"""统计与趋势 API。"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, require_admin
from app.db.session import get_db
from app.models import User
from app.services import StatsService, TrackingService

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("/admin/activity")
async def admin_activity(
    days: int = Query(default=7, ge=1, le=90),
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """管理端：全部学员的学习行为汇总（时间趋势/学员排行/行为类型分布）。"""
    return await StatsService(db).admin_activity(days)


@router.get("/admin/traffic")
async def admin_traffic(
    days: int = Query(default=7, ge=1, le=90),
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """管理端：站点流量看板（今日概览 / 按日趋势 / 累计）。"""
    return await TrackingService(db).admin_traffic(days)


@router.get("/overview")
async def overview(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await StatsService(db).overview(user.id)


@router.get("/trend")
async def trend(
    days: int = Query(default=7, ge=1, le=90),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await StatsService(db).trend(user.id, days)


@router.get("/mastery")
async def mastery(
    lesson_id: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await StatsService(db).mastery(user.id, lesson_id)
