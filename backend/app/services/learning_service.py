"""学习主流程：练习会话、答题、进度与每日统计写入。"""
from datetime import datetime, time, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationError
from app.db.mixins import utcnow
from app.events import EventEmitter
from app.models import ContentItem, ErrorItem, LearningSession, StudentProgress, StudyLog
from app.repositories import LearningRepo
from app.schemas.learning import AnswerIn, SessionCompleteIn, SessionStartIn

INTERVALS = [0, 1, 4, 7, 15]
PRACTICE_TYPES = {"word", "phrase", "sentence"}


class LearningService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repo = LearningRepo(db)
        self.events = EventEmitter(db)

    # ---- 会话 ----
    async def start_session(self, user_id: str, data: SessionStartIn) -> dict:
        lesson = await self.repo.get_lesson(data.lesson_id)
        if not lesson:
            raise NotFoundError("课程不存在")

        items = await self.repo.list_items(lesson.id)
        items = [i for i in items if i.type in PRACTICE_TYPES]
        by_id = {i.id: i for i in items}
        if data.item_ids is not None:
            selected = []
            seen = set()
            for item_id in data.item_ids:
                item = by_id.get(item_id)
                if not item:
                    raise ValidationError(f"内容项 {item_id} 不属于该课程或不可练习")
                if item_id not in seen:
                    selected.append(item)
                    seen.add(item_id)
            items = selected
        if data.limit:
            items = items[: data.limit]
        if not items:
            raise ValidationError("该课程没有可练习的内容")

        session = LearningSession(
            user_id=user_id,
            lesson_id=lesson.id,
            mode=data.mode,
            item_ids=[i.id for i in items],
            total=len(items),
            correct=0,
            wrong=0,
            duration_seconds=0,
            status="active",
            started_at=utcnow(),
            finished_at=None,
        )
        await self.repo.add_session(session)
        return {
            "id": session.id,
            "lessonId": lesson.id,
            "mode": session.mode,
            "total": session.total,
            "status": session.status,
            "startedAt": session.started_at.isoformat(),
            "items": [self._item_out(i) for i in items],
        }

    async def get_session(self, user_id: str, session_id: str) -> LearningSession:
        session = await self.repo.get_session(session_id)
        if not session or session.user_id != user_id:
            raise NotFoundError("练习会话不存在")
        return session

    async def session_out(self, user_id: str, session_id: str) -> dict:
        s = await self.get_session(user_id, session_id)
        return self._session_out(s)

    # ---- 答题 ----
    async def submit_answer(self, user_id: str, session_id: str, data: AnswerIn) -> dict:
        session = await self.get_session(user_id, session_id)
        if session.status != "active":
            raise ValidationError("练习会话已完成，不能继续答题")
        if data.item_id not in session.item_ids:
            raise ValidationError("该内容项不属于当前练习会话")

        item = await self.repo.get_item(data.item_id)
        if not item:
            raise NotFoundError("内容项不存在")

        progress = await self.repo.get_progress(user_id, item.id)
        if not progress:
            progress = await self.repo.new_progress(user_id, item.id)
            await self.repo.add_progress(progress)

        error = await self.repo.get_error(user_id, item.id)
        error_mastered = False
        progress.seen += 1
        progress.last_at = utcnow()
        if data.correct:
            progress.correct += 1
            progress.streak += 1
            progress.level += 1
            progress.due_at = self._due_at(progress.level)
            if progress.streak >= 3:
                progress.mastered = True
            if error and progress.streak >= 3 and not error.mastered:
                error.mastered = True
                error_mastered = True
            session.correct += 1
        else:
            progress.wrong += 1
            progress.streak = 0
            progress.mastered = False
            progress.level = max(0, progress.level - 1)
            progress.due_at = self._due_at(1)
            session.wrong += 1
            error = await self._upsert_error(user_id, item, error, data.wrong_answer, session.lesson_id)

        log = await self.repo.get_study_log(user_id)
        if not log:
            log = await self.repo.new_study_log(user_id)
            await self.repo.add_study_log(log)
        log.practice += 1
        log.correct += 1 if data.correct else 0
        log.wrong += 0 if data.correct else 1
        if data.seconds:
            log.seconds += data.seconds

        await self.events.emit(
            "answer.submitted",
            user_id,
            {"sessionId": session.id, "itemId": item.id, "correct": data.correct, "mode": session.mode},
        )
        if error_mastered:
            await self.events.emit(
                "error.mastered",
                user_id,
                {"itemId": item.id, "lessonId": session.lesson_id},
            )
        await self.db.flush()
        return {
            "itemId": item.id,
            "correct": data.correct,
            "progress": self._progress_out(progress),
            "session": self._session_out(session),
        }

    async def complete_session(self, user_id: str, session_id: str, data: SessionCompleteIn) -> dict:
        session = await self.get_session(user_id, session_id)
        if session.status == "completed":
            return self._session_out(session)

        session.status = "completed"
        session.duration_seconds += data.duration_seconds
        session.finished_at = utcnow()
        log = await self.repo.get_study_log(user_id)
        if not log:
            log = await self.repo.new_study_log(user_id)
            await self.repo.add_study_log(log)
        if data.duration_seconds:
            log.seconds += data.duration_seconds

        total = max(session.total, 1)
        await self.events.emit(
            "session.completed",
            user_id,
            {
                "sessionId": session.id,
                "lessonId": session.lesson_id,
                "total": session.total,
                "correct": session.correct,
                "accuracy": round(session.correct / total * 100),
            },
        )
        await self.db.flush()
        return self._session_out(session)

    # ---- 进度 ----
    async def list_progress(self, user_id: str) -> dict:
        rows = await self.repo.list_progress(user_id)
        return {"items": [self._progress_out(p) for p in rows], "learned": len(rows)}

    async def _upsert_error(
        self,
        user_id: str,
        item: ContentItem,
        error: ErrorItem | None,
        wrong_answer: str | None,
        lesson_id: str,
    ) -> ErrorItem:
        if not error:
            error = ErrorItem(
                user_id=user_id,
                item_id=item.id,
                wrong_answer=wrong_answer or "",
                correct_answer=item.en,
                count=0,
                last_at=utcnow(),
                source_lesson=lesson_id,
                mastered=False,
            )
            await self.repo.add_error(error)
        error.count += 1
        error.wrong_answer = wrong_answer or ""
        error.correct_answer = item.en
        error.last_at = utcnow()
        error.source_lesson = lesson_id
        error.mastered = False
        return error

    @staticmethod
    def _due_at(level: int) -> datetime:
        days = INTERVALS[min(max(level, 1) - 1, len(INTERVALS) - 1)]
        # 队列比较用 UTC 时间，到期日也必须用 UTC，否则本地 00:00-08:00 会错开一天。
        today_utc = datetime.now(timezone.utc).date()
        return datetime.combine(today_utc + timedelta(days=days), time.min, tzinfo=timezone.utc)

    @staticmethod
    def _item_out(item: ContentItem) -> dict:
        return {
            "id": item.id,
            "type": item.type,
            "en": item.en,
            "zh": item.zh,
            "phonetic": item.phonetic,
            "example": item.example,
        }

    @staticmethod
    def _progress_out(progress: StudentProgress) -> dict:
        return {
            "itemId": progress.item_id,
            "level": progress.level,
            "dueAt": progress.due_at.isoformat() if progress.due_at else None,
            "seen": progress.seen,
            "correct": progress.correct,
            "wrong": progress.wrong,
            "streak": progress.streak,
            "mastered": progress.mastered,
            "lastAt": progress.last_at.isoformat() if progress.last_at else None,
        }

    @staticmethod
    def _session_out(session: LearningSession) -> dict:
        total = max(session.total, 1)
        return {
            "id": session.id,
            "lessonId": session.lesson_id,
            "mode": session.mode,
            "total": session.total,
            "correct": session.correct,
            "wrong": session.wrong,
            "accuracy": round(session.correct / total * 100),
            "status": session.status,
            "durationSeconds": session.duration_seconds,
            "startedAt": session.started_at.isoformat() if session.started_at else None,
            "finishedAt": session.finished_at.isoformat() if session.finished_at else None,
            "itemIds": list(session.item_ids or []),
        }
