"""考试模型：考试报告与考试草稿。"""
from datetime import datetime

from sqlalchemy import DateTime, JSON, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import UUIDPkMixin, CreatedAtMixin, utcnow


class ExamReport(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "exam_reports"

    user_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    scope: Mapped[str] = mapped_column(String(32), nullable=False)
    score: Mapped[float] = mapped_column(nullable=False)
    pass_line: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    correct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    report: Mapped[dict] = mapped_column(JSON, nullable=False)


class ExamDraft(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "exam_drafts"

    user_id: Mapped[str] = mapped_column(String(36), nullable=False, unique=True, index=True)
    draft: Mapped[dict] = mapped_column(JSON, nullable=False)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, default=utcnow)
