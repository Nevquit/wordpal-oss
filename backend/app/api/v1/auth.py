"""认证路由：注册、登录、刷新、当前用户。"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.schemas.common import OkResponse
from app.schemas.user import (
    BindEmailConfirmIn, EmailBase, EmailCodeResponse, ForgotResetIn, ForgotSendIn,
    LoginIn, RefreshIn, RegisterIn, TokenOut, TotpCodeIn, UserOut,
)
from app.services import AuthService, EmailService

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/check-username")
async def check_username(
    username: str = Query(min_length=2, max_length=32, pattern=r"^[A-Za-z0-9_]+$"),
    db: AsyncSession = Depends(get_db),
):
    """注册前即时检查用户名是否可用；不泄露账号其他信息。"""
    from app.repositories import UserRepo
    exists = await UserRepo(db).get_by_username(username)
    return {"ok": True, "data": {"available": not bool(exists)}}


@router.post("/register", response_model=TokenOut, status_code=201)
async def register(data: RegisterIn, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).register(data)


@router.post("/login", response_model=TokenOut)
async def login(data: LoginIn, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).login(data.username, data.password)


@router.post("/totp/enable", response_model=TokenOut)
async def totp_enable(data: TotpCodeIn, db: AsyncSession = Depends(get_db)):
    """管理员首次绑定：校验谷歌验证器动态码，启用并返回 5 个恢复码。"""
    return await AuthService(db).totp_enable(data.pending_token, data.code)


@router.post("/totp/verify", response_model=TokenOut)
async def totp_verify(data: TotpCodeIn, db: AsyncSession = Depends(get_db)):
    """已绑定管理员：动态码或恢复码校验，换取正式令牌。"""
    return await AuthService(db).totp_verify(data.pending_token, data.code)


@router.post("/email/bind/send", response_model=EmailCodeResponse, response_model_exclude_none=True)
async def email_bind_send(data: EmailBase, user=Depends(get_current_user), db=Depends(get_db)):
    """登录后绑定邮箱：发送验证码。"""
    return EmailCodeResponse(data=await EmailService(db).send_bind_code(user.id, data.email))


@router.post("/email/bind/confirm", response_model=UserOut)
async def email_bind_confirm(data: BindEmailConfirmIn, user=Depends(get_current_user), db=Depends(get_db)):
    """校验验证码并绑定邮箱。"""
    return UserOut.model_validate(await EmailService(db).bind_email(user.id, data.email, data.code), from_attributes=True)


@router.post("/password/forgot/send", response_model=EmailCodeResponse, response_model_exclude_none=True)
async def password_forgot_send(data: ForgotSendIn, db=Depends(get_db)):
    """忘记密码：向已绑定邮箱发送验证码（未绑定时不泄露）。"""
    return EmailCodeResponse(data=await EmailService(db).send_reset_code(data.email))


@router.post("/password/forgot/reset", response_model=OkResponse)
async def password_forgot_reset(data: ForgotResetIn, db=Depends(get_db)):
    """忘记密码：校验验证码并设置新密码。"""
    await EmailService(db).reset_password(data.email, data.code, data.password)
    return OkResponse(data={"reset": True})


@router.post("/refresh", response_model=TokenOut)
async def refresh(data: RefreshIn, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).refresh(data.refresh_token)


@router.get("/me", response_model=UserOut)
async def me(user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    from app.services import TextbookService
    viewer = None if user.role == "admin" else user.id
    ids, _revoked = await TextbookService(db).filter_imported_ids(user.imported_books, user.role, viewer)
    out = UserOut.model_validate(user, from_attributes=True)
    out.imported_books = ids
    return out


@router.post("/logout", response_model=OkResponse)
async def logout(user=Depends(get_current_user)):
    """JWT 为无状态令牌，登出由前端丢弃令牌；此端点仅用于审计占位。"""
    return OkResponse(data={"logged_out": True})
