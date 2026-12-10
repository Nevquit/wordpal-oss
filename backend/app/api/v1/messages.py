"""站内消息：教材访问申请的收件箱、已读与作者授权。"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.services import TextbookService

router = APIRouter(prefix="/messages", tags=["messages"])


@router.get("/inbox")
async def inbox(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await TextbookService(db).inbox(user.id)


@router.post("/read-all")
async def read_all(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    n = await TextbookService(db).mark_all_read(user.id)
    return {"updated": n}


@router.post("/{req_id}/read")
async def mark_read(
    req_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    req = await TextbookService(db).mark_read(user.id, req_id)
    return {"id": req.id, "is_read": bool(req.is_read)}


@router.post("/{req_id}/authorize")
async def authorize(
    req_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    req = await TextbookService(db).authorize(user.id, req_id)
    return {"id": req.id, "status": req.status}
