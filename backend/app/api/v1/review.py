"""复习计划 API。"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.schemas.review import ReviewAnswerIn, ReviewCompleteIn
from app.services import ReviewService

router = APIRouter(prefix="/review", tags=["review"])


@router.get("/queue")
async def review_queue(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ReviewService(db).queue(user.id)


@router.post("/answers")
async def submit_review_answer(
    data: ReviewAnswerIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ReviewService(db).submit_answer(user.id, data)


@router.post("/complete")
async def complete_review(
    data: ReviewCompleteIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ReviewService(db).complete(user.id, data)
