"""当前用户的个性化配置 API：「我的教材」云端同步。"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.core.errors import ValidationError
from app.db.session import get_db
from app.models import User
from app.schemas.common import OkResponse
from app.services import TextbookService

router = APIRouter(prefix="/me", tags=["me"])


class ImportedBooksIn(BaseModel):
    book_ids: list[str] = []


class ProfileVisibilityIn(BaseModel):
    visibility: str


@router.get("/imported-books", response_model=OkResponse)
async def get_imported_books(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    viewer = None if user.role == "admin" else user.id
    ids, revoked = await TextbookService(db).filter_imported_ids(user.imported_books, user.role, viewer)
    return OkResponse(data={"book_ids": ids, "revoked_ids": revoked})


@router.put("/imported-books", response_model=OkResponse)
async def put_imported_books(
    data: ImportedBooksIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # 去重且保持顺序；全量覆盖（换电脑后本地为权威）
    seen = set()
    ids = []
    for bid in data.book_ids:
        bid = str(bid)
        if bid and bid not in seen:
            seen.add(bid)
            ids.append(bid)
    user.imported_books = ids
    await db.flush()
    return OkResponse(data={"book_ids": ids})


@router.put("/profile-visibility", response_model=OkResponse)
async def put_profile_visibility(
    data: ProfileVisibilityIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """本期仅公开/隐藏两档；好友档由后续好友模块接入策略层。"""
    if data.visibility not in ("public", "private"):
        raise ValidationError("主页可见范围仅支持 public 或 private")
    user.profile_visibility = data.visibility
    await db.flush()
    return OkResponse(data={"visibility": user.profile_visibility})
