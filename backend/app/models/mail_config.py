"""邮件配置单例表：管理后台页面保存的 SMTP 配置，覆盖环境变量默认值。"""
from sqlalchemy import Boolean, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MailConfig(Base):
    __tablename__ = "mail_config"

    id: Mapped[str] = mapped_column(String(16), primary_key=True, default="default")
    host: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    port: Mapped[int] = mapped_column(Integer, nullable=False, default=587)
    user: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    password: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    sender: Mapped[str] = mapped_column(String(255), nullable=False, default="WordPal <noreply@wordpal.local>")
    use_tls: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    code_ttl_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    resend_cooldown_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    proxy: Mapped[str] = mapped_column(String(255), nullable=False, default="")
