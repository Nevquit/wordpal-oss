"""账号与班级管理路由（管理员/教师）。

注意：静态路径（classes、audit）必须声明在 /{user_id} 之前，避免被动态段吞掉。
"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin, require_admin
from app.db.session import get_db
from app.models import User
from app.schemas.common import OkResponse
from app.schemas.user import (
    AuditOut,
    ClassIn,
    ClassOut,
    ResetPasswordIn,
    UserCreateIn,
    UserOut,
    UserPatchIn,
)
from app.services import UserService

router = APIRouter(prefix="/users", tags=["users"])


def to_user_out(u: User) -> UserOut:
    return UserOut.model_validate(u, from_attributes=True)


# ---- 班级（静态路径优先）----
@router.get("/classes/list", response_model=list[ClassOut])
async def list_classes(
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    items = await UserService(db).list_classes()
    return [ClassOut.model_validate(i, from_attributes=True) for i in items]


@router.post("/classes", response_model=ClassOut, status_code=201)
async def create_class(
    data: ClassIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    item = await UserService(db).create_class(data, operator.id)
    return ClassOut.model_validate(item, from_attributes=True)


@router.delete("/classes/{class_id}", response_model=OkResponse)
async def delete_class(
    class_id: str,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await UserService(db).delete_class(class_id, operator.id)
    return OkResponse(data={"deleted": class_id})


# ---- 审计 ----
@router.get("/audit/logs", response_model=list[AuditOut])
async def list_audit(
    limit: int = Query(default=100, ge=1, le=500),
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    items = await UserService(db).list_audit(limit)
    return [AuditOut.model_validate(i, from_attributes=True) for i in items]


# ---- 账号 ----
@router.get("", response_model=list[UserOut])
async def list_users(
    role: str | None = None,
    status: str | None = None,
    class_id: str | None = None,
    keyword: str | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=200),
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    users, _ = await UserService(db).list_users(
        role=role, status=status, class_id=class_id, keyword=keyword, offset=offset, limit=limit
    )
    return [to_user_out(u) for u in users]


@router.post("", response_model=UserOut, status_code=201)
async def create_user(
    data: UserCreateIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    return to_user_out(await UserService(db).create_user(data, operator.id))


@router.get("/{user_id}", response_model=UserOut)
async def get_user(
    user_id: str,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    return to_user_out(await UserService(db).get_user(user_id))


@router.patch("/{user_id}", response_model=UserOut)
async def patch_user(
    user_id: str,
    data: UserPatchIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    return to_user_out(await UserService(db).patch_user(user_id, data, operator.id))


@router.delete("/{user_id}", response_model=OkResponse)
async def delete_user(
    user_id: str,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await UserService(db).delete_user(user_id, operator.id)
    return OkResponse(data={"deleted": user_id})


@router.post("/{user_id}/reset-password", response_model=OkResponse)
async def reset_password(
    user_id: str,
    data: ResetPasswordIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await UserService(db).reset_password(user_id, data.password, operator.id)
    return OkResponse(data={"reset": user_id})
