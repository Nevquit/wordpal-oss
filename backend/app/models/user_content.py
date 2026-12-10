"""用户发布内容模型：审核通过后从暂存库并入，供分享/导入。

price 字段为后续积分收费预留，本期恒为 0；visibility 本期仅 public/private，
后续好友档由策略层扩展，不改表结构。
"""
from sqlalchemy import JSON, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import UUIDPkMixin, CreatedAtMixin


class UserBook(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "user_books"

    owner_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    submission_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    textbook_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    # 分享内容副本：学员导入时直接下发，避免走 /textbooks 的管理员白名单授权体系。
    payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    subtitle: Mapped[str | None] = mapped_column(String(255), nullable=True)
    price: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    visibility: Mapped[str] = mapped_column(String(16), nullable=False, default="public", index=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="published", index=True)
    downloads: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class AgreementAcceptance(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "agreement_acceptances"

    user_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    agreement_version: Mapped[str] = mapped_column(String(32), nullable=False)
