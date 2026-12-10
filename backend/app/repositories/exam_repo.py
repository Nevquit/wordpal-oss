"""考试草稿与报告数据访问。"""
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ExamDraft, ExamReport


class ExamRepo:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_draft(self, user_id: str) -> ExamDraft | None:
        result = await self.db.execute(select(ExamDraft).where(ExamDraft.user_id == user_id))
        return result.scalar_one_or_none()

    async def save_draft(self, user_id: str, draft: dict) -> ExamDraft:
        row = await self.get_draft(user_id)
        if not row:
            row = ExamDraft(user_id=user_id, draft=draft)
            self.db.add(row)
        else:
            row.draft = draft
            from app.db.mixins import utcnow

            row.updated_at = utcnow()
        await self.db.flush()
        return row

    async def delete_draft(self, user_id: str) -> None:
        row = await self.get_draft(user_id)
        if row:
            await self.db.delete(row)
            await self.db.flush()

    async def add_report(self, report: ExamReport) -> ExamReport:
        self.db.add(report)
        await self.db.flush()
        return report

    async def get_report(self, user_id: str, report_id: str) -> ExamReport | None:
        result = await self.db.execute(
            select(ExamReport).where(ExamReport.id == report_id, ExamReport.user_id == user_id)
        )
        return result.scalar_one_or_none()

    async def list_reports(self, user_id: str) -> list[ExamReport]:
        result = await self.db.execute(
            select(ExamReport)
            .where(ExamReport.user_id == user_id)
            .order_by(ExamReport.created_at.desc())
        )
        return list(result.scalars().all())
