"""站外学习市场：公开分组读取，admin 增删。"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin
from app.db.session import get_db
from app.models import User
from app.schemas.common import OkResponse
from app.schemas.market import LinkIn
from app.services import MarketService

router = APIRouter(prefix="/market", tags=["market"])


@router.get("")
async def list_market(db: AsyncSession = Depends(get_db)):
    """公开：所有用户（含访客）可浏览外链列表。"""
    data = await MarketService(db).grouped()
    return OkResponse(data=data)


@router.post("", response_model=OkResponse, status_code=201)
async def add_link(
    data: LinkIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    return OkResponse(data=await MarketService(db).add(data))


@router.delete("/{link_id}", response_model=OkResponse)
async def delete_link(
    link_id: str,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await MarketService(db).delete(link_id)
    return OkResponse()
