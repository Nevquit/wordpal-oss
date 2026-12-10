"""健康检查：/health 不依赖数据库，/health/db 检查数据库连通性。"""
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app import __version__
from app.core.config import settings
from app.db.session import get_db
from app.core.errors import AppError

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict:
    return {
        "ok": True,
        "service": settings.app_name,
        "version": __version__,
        "status": "healthy",
    }


@router.get("/health/db")
async def health_db(db: AsyncSession = Depends(get_db)) -> dict:
    try:
        await db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise AppError(503, "DB_UNAVAILABLE", "数据库不可用", detail=str(exc))
    return {"ok": True, "database": "connected"}
