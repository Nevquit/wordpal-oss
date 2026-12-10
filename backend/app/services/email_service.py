"""邮箱验证业务：绑定邮箱、发送验证码、校验验证码、找回密码。"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.email_code import generate_code, hash_code, verify_code
from app.core.errors import ConflictError, UnauthorizedError, ValidationError
from app.core.mail_runtime import runtime
from app.core import mailer
from app.core.security import hash_password
from app.models import EmailCode, User
from app.repositories import UserRepo
from app.schemas.user import EmailCodeOut


class EmailService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.users = UserRepo(db)

    async def _recent_code(self, email: str, purpose: str) -> EmailCode | None:
        result = await self.db.execute(
            select(EmailCode)
            .where(EmailCode.email == email, EmailCode.purpose == purpose)
            .order_by(EmailCode.created_at.desc())
        )
        return result.scalars().first()

    async def _issue(self, email: str, purpose: str) -> EmailCodeOut:
        # 按当前请求会话刷新配置，管理后台保存后立即生效
        cfg = await runtime.load(self.db)
        recent = await self._recent_code(email, purpose)
        now = datetime.now(timezone.utc)
        if recent and recent.created_at:
            created = recent.created_at
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            if (now - created).total_seconds() < cfg.resend_cooldown_seconds:
                raise ValidationError("验证码发送过于频繁，请稍后再试")
        code = generate_code()
        row = EmailCode(
            email=email,
            code_hash=hash_code(code, email, purpose),
            purpose=purpose,
            expires_at=now + timedelta(minutes=cfg.code_ttl_minutes),
            used=False,
            attempts=0,
        )
        self.db.add(row)
        await self.db.flush()
        if not mailer.send_verification_code(email, code, purpose):
            raise ValidationError("邮件发送失败：" + (mailer.last_error or "请检查服务端邮件配置"))
        return EmailCodeOut(sent=True)

    async def send_bind_code(self, user_id: str, email: str) -> EmailCodeOut:
        """绑定邮箱发码。邮箱已被占用时不泄露该事实，不回显验证码。"""
        holder = await self._by_email(email)
        if holder and holder.id != user_id:
            return EmailCodeOut(sent=True)
        return await self._issue(email, "bind")

    async def bind_email(self, user_id: str, email: str, code: str) -> User:
        holder = await self._by_email(email)
        if holder and holder.id != user_id:
            raise ConflictError("该邮箱已被其他账号绑定")
        row = await self._consume(email, "bind", code)
        user = await self.users.get_by_id(user_id)
        if not user:
            raise UnauthorizedError("账号不存在")
        user.email = email
        row.used = True
        await self.db.flush()
        return user

    async def send_reset_code(self, email: str) -> EmailCodeOut:
        """找回密码发码。邮箱未绑定账号时不泄露，不回显验证码。"""
        user = await self._by_email(email)
        if not user:
            return EmailCodeOut(sent=True)
        return await self._issue(email, "reset")

    async def reset_password(self, email: str, code: str, password: str) -> None:
        row = await self._consume(email, "reset", code)
        user = await self._by_email(email)
        if not user:
            raise UnauthorizedError("验证码无效")
        user.password_hash = hash_password(password)
        row.used = True
        await self.db.flush()

    async def _by_email(self, email: str) -> User | None:
        result = await self.db.execute(select(User).where(User.email == email))
        return result.scalars().first()

    async def _consume(self, email: str, purpose: str, code: str) -> EmailCode:
        row = await self._recent_code(email, purpose)
        if not row or row.used:
            raise UnauthorizedError("验证码错误或已使用")
        expires = row.expires_at
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > expires:
            raise UnauthorizedError("验证码已过期")
        if not verify_code(code, email, purpose, row.code_hash):
            row.attempts += 1
            await self.db.flush()
            raise UnauthorizedError("验证码错误")
        return row
