"""账号与组织模型：班级、用户、审计日志。"""
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import UUIDPkMixin, CreatedAtMixin, utcnow


class Class(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "classes"

    grade: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False)


class User(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "users"

    username: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False, default="user", index=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active", index=True)
    grade: Mapped[str | None] = mapped_column(String(32), nullable=True)
    class_id: Mapped[str | None] = mapped_column(ForeignKey("classes.id"), nullable=True, index=True)
    pet_kind: Mapped[str | None] = mapped_column(String(10), nullable=True)
    pet_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    email: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    totp_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    totp_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    totp_recovery_codes: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    imported_books: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    # 个人主页可见范围：public（所有人）/ private（仅自己）；好友档后续由可见性策略扩展
    profile_visibility: Mapped[str] = mapped_column(String(16), nullable=False, default="public")


class AuditLog(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "audit_logs"

    operator_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    target_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    detail: Mapped[dict | None] = mapped_column(JSON, nullable=True)
