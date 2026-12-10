"""错题本 API。"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.services import ReviewService

router = APIRouter(prefix="/errors", tags=["errors"])


@router.get("")
async def list_errors(
    mastered: bool | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ReviewService(db).list_errors(user.id, mastered)


@router.post("/{error_id}/mastered")
async def master_error(
    error_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ReviewService(db).master_error(user.id, error_id)


@router.delete("/{error_id}")
async def delete_error(
    error_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ReviewService(db).delete_error(user.id, error_id)
