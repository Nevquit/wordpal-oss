"""考试组卷、草稿、交卷与报告 API。"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.schemas.exam import ExamDraftUpdateIn, ExamPaperIn, ExamSubmitIn
from app.services import ExamService

router = APIRouter(prefix="/exams", tags=["exams"])


@router.post("/paper", status_code=201)
async def create_paper(
    data: ExamPaperIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ExamService(db).create_paper(user.id, data)


@router.get("/draft")
async def get_draft(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ExamService(db).get_draft(user.id)


@router.put("/draft")
async def update_draft(
    data: ExamDraftUpdateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ExamService(db).update_draft(user.id, data)


@router.delete("/draft")
async def delete_draft(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ExamService(db).delete_draft(user.id)


@router.post("/submit")
async def submit_exam(
    data: ExamSubmitIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ExamService(db).submit(user.id, data)


@router.get("/reports")
async def list_reports(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ExamService(db).list_reports(user.id)


@router.get("/reports/{report_id}")
async def get_report(
    report_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ExamService(db).get_report(user.id, report_id)
