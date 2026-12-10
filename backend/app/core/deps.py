"""依赖注入：当前用户与 RBAC 角色校验。

系统只有两种角色：user（普通用户，读写自己的学习数据）、admin（管理员，含教材与账号管理）。
"""
from typing import Callable

from fastapi import Depends, Header
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.security import decode_token
from app.db.session import get_db
from app.models import User

ROLE_ADMIN = "admin"
ROLE_USER = "user"
VALID_ROLES = {ROLE_ADMIN, ROLE_USER}


async def get_current_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise UnauthorizedError("缺少 Bearer 令牌")
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_token(token, expected_type="access")
    user = await db.get(User, payload["sub"])
    if not user:
        raise UnauthorizedError("用户不存在")
    if user.status != "active":
        raise ForbiddenError("账号已停用")
    return user


async def get_optional_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """公开只读接口用：无令牌或令牌无效时按访客处理，不阻断请求。"""
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = decode_token(token, expected_type="access")
    except UnauthorizedError:
        return None
    user = await db.get(User, payload["sub"])
    if not user or user.status != "active":
        return None
    return user


def require_roles(*allowed: str) -> Callable:
    """生成角色校验依赖，如 require_roles('admin')。"""

    async def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise ForbiddenError("当前角色无权执行该操作")
        return user

    return checker


require_admin = require_roles(ROLE_ADMIN)
