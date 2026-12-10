"""密码哈希（bcrypt + SHA256 预哈希）与 JWT 令牌签发/校验。"""
import hashlib
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt

from app.core.config import settings
from app.core.errors import UnauthorizedError


def _prehash(password: str) -> bytes:
    """先 SHA256 再交给 bcrypt，规避 bcrypt 72 字节限制。"""
    return hashlib.sha256(password.encode("utf-8")).hexdigest().encode("ascii")


def hash_password(password: str) -> str:
    return bcrypt.hashpw(_prehash(password), bcrypt.gensalt()).decode("ascii")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(_prehash(password), hashed.encode("ascii"))
    except (ValueError, TypeError):
        return False


def _create_token(payload: dict[str, Any], expires_delta: timedelta, token_type: str) -> str:
    now = datetime.now(timezone.utc)
    data = dict(payload)
    data.update(
        {
            "iat": now,
            "exp": now + expires_delta,
            "typ": token_type,
        }
    )
    return jwt.encode(data, settings.secret_key, algorithm=settings.algorithm)


def create_access_token(user_id: str, role: str, extra: dict[str, Any] | None = None) -> str:
    payload = {"sub": user_id, "role": role}
    if extra:
        payload.update(extra)
    return _create_token(
        payload,
        timedelta(minutes=settings.access_token_expire_minutes),
        "access",
    )


def create_refresh_token(user_id: str) -> str:
    return _create_token(
        {"sub": user_id},
        timedelta(days=settings.refresh_token_expire_days),
        "refresh",
    )


def create_totp_pending_token(user_id: str) -> str:
    """二次验证中间令牌：5 分钟有效，仅能访问 /auth/totp/* 接口。"""
    return _create_token({"sub": user_id}, timedelta(minutes=5), "totp_pending")


def decode_token(token: str, expected_type: str = "access") -> dict[str, Any]:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except jwt.ExpiredSignatureError:
        raise UnauthorizedError("令牌已过期")
    except jwt.InvalidTokenError:
        raise UnauthorizedError("令牌无效")
    if payload.get("typ") != expected_type:
        raise UnauthorizedError("令牌类型错误")
    if not payload.get("sub"):
        raise UnauthorizedError("令牌缺少用户标识")
    return payload
