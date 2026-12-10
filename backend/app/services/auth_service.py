"""认证业务逻辑：注册、登录、刷新、管理员 TOTP 二次验证。"""
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError, UnauthorizedError
from app.core.security import (
    create_access_token,
    create_refresh_token,
    create_totp_pending_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.core.totp import (
    generate_recovery_codes,
    generate_secret,
    hash_recovery,
    otpauth_uri,
    verify_recovery,
    verify_totp,
)
from app.models import User
from app.repositories import UserRepo
from app.schemas.user import RegisterIn, TokenOut


class AuthService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.users = UserRepo(db)

    async def register(self, data: RegisterIn) -> TokenOut:
        if await self.users.get_by_username(data.username):
            raise ConflictError("用户名已存在")
        user = User(
            username=data.username,
            password_hash=hash_password(data.password),
            name=data.name,
            # 公开注册一律普通用户：绝不能采信客户端传入的 role。
            # 管理员账号只能由 require_admin 保护的 POST /api/v1/users 创建，
            # 且必须完成 TOTP 绑定，避免公开注册直接签发管理员令牌绕过二次验证。
            role="user",
            grade=data.grade,
            class_id=data.class_id,
            pet_kind=data.pet_kind,
            pet_name=data.pet_name,
            status="active",
        )
        await self.users.add(user)
        await self._track("register", user.id)
        return self._tokens(user)

    async def login(self, username: str, password: str) -> TokenOut:
        user = await self.users.get_by_username(username)
        if not user or not verify_password(password, user.password_hash):
            raise UnauthorizedError("用户名或密码错误")
        if user.status != "active":
            raise UnauthorizedError("账号已停用")
        user.last_login_at = datetime.now(timezone.utc)
        await self.db.flush()
        # 密码校验通过即记登录事件（含管理员 TOTP 中间态），埋点失败不影响登录。
        await self._track("login", user.id)
        # 管理员强制二次验证：密码正确后只发中间令牌，未绑定则一并返回绑定密钥。
        if user.role == "admin":
            body = dict(
                user_id=user.id,
                role=user.role,
                access_token="",
                refresh_token="",
                requires_totp=True,
                pending_token=create_totp_pending_token(user.id),
            )
            if not user.totp_enabled:
                if not user.totp_secret:
                    user.totp_secret = generate_secret()
                    await self.db.flush()
                body["totp_secret"] = user.totp_secret
                body["totp_uri"] = otpauth_uri(user.totp_secret, user.username)
            return TokenOut(**body)
        return self._tokens(user)

    async def _track(self, event_type: str, user_id: str) -> None:
        """埋点失败不影响认证主流程；独立 flush 让事件随本次请求事务落库。"""
        try:
            from app.services.tracking_service import TrackingService

            await TrackingService(self.db).record(event_type, user_id=user_id)
        except Exception:
            pass

    async def _pending_admin(self, pending_token: str) -> User:
        payload = decode_token(pending_token, expected_type="totp_pending")
        user = await self.users.get_by_id(payload["sub"])
        if not user or user.status != "active" or user.role != "admin":
            raise UnauthorizedError("二次验证会话无效，请重新登录")
        return user

    async def totp_enable(self, pending_token: str, code: str) -> TokenOut:
        """首次绑定：校验动态码后启用二次验证，返回 5 个一次性恢复码。"""
        user = await self._pending_admin(pending_token)
        if user.totp_enabled:
            raise ConflictError("该账号已启用二次验证")
        if not user.totp_secret or not verify_totp(user.totp_secret, code):
            raise UnauthorizedError("动态码错误或已过期")
        codes = generate_recovery_codes(5)
        user.totp_enabled = True
        user.totp_recovery_codes = [hash_recovery(c) for c in codes]
        await self.db.flush()
        out = self._tokens(user)
        out.recovery_codes = codes
        return out

    async def totp_verify(self, pending_token: str, code: str) -> TokenOut:
        """已绑定账号：动态码或恢复码二选一，校验通过换正式令牌。"""
        user = await self._pending_admin(pending_token)
        if not user.totp_enabled or not user.totp_secret:
            raise ConflictError("该账号尚未绑定验证器，请先完成绑定")
        if verify_totp(user.totp_secret, code):
            return self._tokens(user)
        ok, remaining = verify_recovery(code, user.totp_recovery_codes or [])
        if ok:
            user.totp_recovery_codes = remaining
            await self.db.flush()
            return self._tokens(user)
        raise UnauthorizedError("动态码或恢复码错误")

    async def refresh(self, refresh_token: str) -> TokenOut:
        payload = decode_token(refresh_token, expected_type="refresh")
        user = await self.users.get_by_id(payload["sub"])
        if not user or user.status != "active":
            raise UnauthorizedError("账号不可用")
        return self._tokens(user)

    @staticmethod
    def _tokens(user: User) -> TokenOut:
        return TokenOut(
            access_token=create_access_token(user.id, user.role),
            refresh_token=create_refresh_token(user.id),
            user_id=user.id,
            role=user.role,
        )
