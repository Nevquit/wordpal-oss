"""学习过程数据访问：练习会话、进度、错题、每日日志。"""
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.mixins import utcnow
from app.models import ContentItem, ErrorItem, LearningSession, Lesson, StudentProgress, StudyLog
from app.repositories.textbook_repo import TextbookRepo


class LearningRepo:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.textbooks = TextbookRepo(db)

    async def get_lesson(self, lesson_id: str) -> Lesson | None:
        return await self.db.get(Lesson, lesson_id)

    async def list_items(self, lesson_id: str) -> list[ContentItem]:
        return await self.textbooks.list_items(lesson_id)

    async def get_item(self, item_id: str) -> ContentItem | None:
        return await self.db.get(ContentItem, item_id)

    async def add_session(self, session: LearningSession) -> LearningSession:
        self.db.add(session)
        await self.db.flush()
        return session

    async def get_session(self, session_id: str) -> LearningSession | None:
        return await self.db.get(LearningSession, session_id)

    async def get_progress(self, user_id: str, item_id: str) -> StudentProgress | None:
        result = await self.db.execute(
            select(StudentProgress).where(
                StudentProgress.user_id == user_id,
                StudentProgress.item_id == item_id,
            )
        )
        return result.scalar_one_or_none()

    async def add_progress(self, progress: StudentProgress) -> StudentProgress:
        self.db.add(progress)
        await self.db.flush()
        return progress

    async def list_progress(self, user_id: str) -> list[StudentProgress]:
        result = await self.db.execute(
            select(StudentProgress).where(StudentProgress.user_id == user_id).order_by(StudentProgress.created_at)
        )
        return list(result.scalars().all())

    async def get_error(self, user_id: str, item_id: str) -> ErrorItem | None:
        result = await self.db.execute(
            select(ErrorItem).where(ErrorItem.user_id == user_id, ErrorItem.item_id == item_id)
        )
        return result.scalar_one_or_none()

    async def add_error(self, error: ErrorItem) -> ErrorItem:
        self.db.add(error)
        await self.db.flush()
        return error

    async def get_error_by_id(self, error_id: str) -> ErrorItem | None:
        return await self.db.get(ErrorItem, error_id)

    async def list_errors(self, user_id: str, mastered: bool | None = None) -> list[ErrorItem]:
        stmt = select(ErrorItem).where(ErrorItem.user_id == user_id)
        if mastered is not None:
            stmt = stmt.where(ErrorItem.mastered == mastered)
        stmt = stmt.order_by(ErrorItem.mastered, ErrorItem.last_at.desc())
        result = await self.db.execute(stmt)
        return list(result.scalars().all())

    async def get_study_log(self, user_id: str, day: str | None = None) -> StudyLog | None:
        day = day or date.today().isoformat()
        result = await self.db.execute(
            select(StudyLog).where(StudyLog.user_id == user_id, StudyLog.date == day)
        )
        return result.scalar_one_or_none()

    async def add_study_log(self, log: StudyLog) -> StudyLog:
        self.db.add(log)
        await self.db.flush()
        return log

    async def list_study_logs(self, user_id: str) -> list[StudyLog]:
        result = await self.db.execute(
            select(StudyLog).where(StudyLog.user_id == user_id).order_by(StudyLog.date)
        )
        return list(result.scalars().all())

    async def new_progress(self, user_id: str, item_id: str) -> StudentProgress:
        return StudentProgress(
            user_id=user_id,
            item_id=item_id,
            level=0,
            due_at=utcnow(),
            seen=0,
            correct=0,
            wrong=0,
            streak=0,
            mastered=False,
            last_at=None,
        )

    async def new_study_log(self, user_id: str) -> StudyLog:
        return StudyLog(
            user_id=user_id,
            date=date.today().isoformat(),
            seconds=0,
            practice=0,
            correct=0,
            wrong=0,
            reviews=0,
            exams=0,
        )
