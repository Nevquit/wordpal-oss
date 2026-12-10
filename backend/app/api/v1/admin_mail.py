"""管理后台邮件管理：配置读写（脱敏）、测试发信、验证码发送记录。"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin
from app.core.mail_runtime import MailSettings, runtime
from app.core import mailer
from app.db.session import get_db
from app.models import EmailCode, MailConfig, User
from app.schemas.admin_mail import (
    MailCodeOut,
    MailCodesOut,
    MailCodesResponse,
    MailConfigIn,
    MailConfigResponse,
    MailStatusOut,
    MailStatusResponse,
    MailTestOut,
    MailTestResponse,
)
from app.schemas.user import EmailBase

router = APIRouter(prefix="/admin/mail", tags=["admin-mail"])


def _status_out() -> MailStatusOut:
    cfg = runtime.current()
    return MailStatusOut(
        configured=bool(cfg.host),
        host=cfg.host,
        port=cfg.port,
        user=cfg.user,
        password_set=bool(cfg.password),
        sender=cfg.sender,
        use_tls=cfg.use_tls,
        code_ttl_minutes=cfg.code_ttl_minutes,
        resend_cooldown_seconds=cfg.resend_cooldown_seconds,
        proxy=cfg.proxy,
    )


@router.get("/status", response_model=MailStatusResponse)
async def mail_status(
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await runtime.load(db)
    return MailStatusResponse(data=_status_out())


@router.get("/config", response_model=MailConfigResponse)
async def mail_config_get(
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """读取当前生效配置（密码不回显，只给 password_set）。"""
    await runtime.load(db)
    return MailConfigResponse(data=_status_out())


@router.put("/config", response_model=MailConfigResponse)
async def mail_config_save(
    data: MailConfigIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """保存 SMTP 配置到数据库并立即生效。password 留空表示保留原密码。"""
    row = (await db.execute(select(MailConfig).where(MailConfig.id == "default"))).scalar_one_or_none()
    if row is None:
        row = MailConfig(id="default")
        db.add(row)
    current = runtime.current()
    row.host = data.host
    row.port = data.port
    row.user = data.user
    # 密码留空：保留已保存的密码；首次保存则沿用环境变量里的密码
    if data.password:
        row.password = data.password
    elif not row.password:
        row.password = current.password
    row.sender = data.sender
    row.use_tls = data.use_tls
    row.code_ttl_minutes = data.code_ttl_minutes
    row.resend_cooldown_seconds = data.resend_cooldown_seconds
    row.proxy = data.proxy
    await db.flush()

    runtime.apply(MailSettings(
        host=row.host, port=row.port, user=row.user, password=row.password,
        sender=row.sender, use_tls=bool(row.use_tls),
        code_ttl_minutes=row.code_ttl_minutes, resend_cooldown_seconds=row.resend_cooldown_seconds,
        proxy=row.proxy or "",
    ))
    return MailConfigResponse(data=_status_out())


@router.delete("/config", response_model=MailConfigResponse)
async def mail_config_reset(
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """清除页面配置，回退到服务器环境变量。"""
    row = (await db.execute(select(MailConfig).where(MailConfig.id == "default"))).scalar_one_or_none()
    if row is not None:
        await db.delete(row)
        await db.flush()
    runtime.clear()
    return MailConfigResponse(data=_status_out())


@router.post("/test", response_model=MailTestResponse)
async def mail_test(
    data: EmailBase,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await runtime.load(db)
    if not runtime.current().host:
        return MailTestResponse(data=MailTestOut(sent=False, error="未配置 SMTP，请先在上方保存邮件配置"))
    ok = mailer.send_text(data.email, "词伴 WordPal 邮件测试", "这是一封来自词伴 WordPal 管理后台的测试邮件。收到即表示邮件通道配置正确。")
    return MailTestResponse(data=MailTestOut(sent=bool(ok), error="" if ok else mailer.last_error))


@router.get("/codes", response_model=MailCodesResponse)
async def mail_codes(
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=200),
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    total = (await db.execute(select(func.count(EmailCode.id)))).scalar() or 0
    rows = (await db.execute(
        select(EmailCode).order_by(EmailCode.created_at.desc()).offset(offset).limit(limit)
    )).scalars().all()
    items = [MailCodeOut(
        id=r.id, email=r.email, purpose=r.purpose, created_at=r.created_at,
        expires_at=r.expires_at, used=bool(r.used), attempts=r.attempts,
    ) for r in rows]
    return MailCodesResponse(data=MailCodesOut(items=items, total=total, offset=offset, limit=limit))
