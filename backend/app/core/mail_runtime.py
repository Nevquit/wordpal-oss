"""邮件运行时配置：默认动态读环境变量，管理后台保存后由数据库覆盖。

内存里只存一份 DB 覆盖值；无覆盖（或 clear）时每次都读 settings，
因此不同测试的内存库之间不会串配置，monkeypatch 环境变量的旧测试也继续有效。
"""
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings


@dataclass
class MailSettings:
    host: str = ""
    port: int = 587
    user: str = ""
    password: str = ""
    sender: str = "WordPal <noreply@wordpal.local>"
    use_tls: bool = True
    code_ttl_minutes: int = 5
    resend_cooldown_seconds: int = 60
    proxy: str = ""  # 可选，格式 host:port；SMTP 直连受限时走 HTTP CONNECT 代理


def _from_env() -> MailSettings:
    return MailSettings(
        host=settings.smtp_host or "",
        port=settings.smtp_port,
        user=settings.smtp_user or "",
        password=settings.smtp_password or "",
        sender=settings.smtp_from or "WordPal <noreply@wordpal.local>",
        use_tls=settings.smtp_use_tls,
        code_ttl_minutes=settings.email_code_ttl_minutes,
        resend_cooldown_seconds=settings.email_resend_cooldown_seconds,
        proxy=getattr(settings, "smtp_proxy", "") or "",
    )


class MailRuntime:
    def __init__(self):
        self._override: MailSettings | None = None

    def current(self) -> MailSettings:
        return self._override if self._override is not None else _from_env()

    def clear(self) -> None:
        """清除 DB 覆盖，回退环境变量（重启/测试隔离用）。"""
        self._override = None

    def apply(self, s: MailSettings) -> None:
        self._override = s

    async def load(self, db: AsyncSession) -> MailSettings:
        """按当前会话从 DB 刷新；无记录时回退环境变量。"""
        from app.models import MailConfig

        row = (await db.execute(select(MailConfig).where(MailConfig.id == "default"))).scalar_one_or_none()
        if row is None:
            self._override = None
        else:
            self._override = MailSettings(
                host=row.host or "",
                port=row.port,
                user=row.user or "",
                password=row.password or "",
                sender=row.sender or "WordPal <noreply@wordpal.local>",
                use_tls=bool(row.use_tls),
                code_ttl_minutes=row.code_ttl_minutes,
                resend_cooldown_seconds=row.resend_cooldown_seconds,
                proxy=getattr(row, "proxy", "") or "",
            )
        return self.current()


runtime = MailRuntime()
