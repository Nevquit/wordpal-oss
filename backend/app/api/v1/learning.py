"""学习会话、答题与进度 API。"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.schemas.learning import AnswerIn, SessionCompleteIn, SessionStartIn
from app.services import LearningService

router = APIRouter(prefix="/learning", tags=["learning"])


@router.post("/sessions", status_code=201)
async def start_session(
    data: SessionStartIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await LearningService(db).start_session(user.id, data)


@router.get("/progress")
async def list_progress(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await LearningService(db).list_progress(user.id)


@router.get("/sessions/{session_id}")
async def get_session(
    session_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await LearningService(db).session_out(user.id, session_id)


@router.post("/sessions/{session_id}/answers")
async def submit_answer(
    session_id: str,
    data: AnswerIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await LearningService(db).submit_answer(user.id, session_id, data)


@router.post("/sessions/{session_id}/complete")
async def complete_session(
    session_id: str,
    data: SessionCompleteIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await LearningService(db).complete_session(user.id, session_id, data)
