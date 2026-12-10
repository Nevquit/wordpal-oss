"""本地学习数据迁移 API。"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.schemas.migration import LocalImportIn
from app.services import MigrationService

router = APIRouter(prefix="/migration", tags=["migration"])


@router.post("/local")
async def import_local(
    data: LocalImportIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await MigrationService(db).import_local(user.id, data)
