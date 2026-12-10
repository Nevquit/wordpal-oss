"""错题本与复习计划：查看错题、掌握错题、拉取到期复习、提交复习结果。"""
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationError
from app.db.mixins import utcnow
from app.events import EventEmitter
from app.models import ErrorItem
from app.repositories import LearningRepo
from app.schemas.review import ReviewAnswerIn, ReviewCompleteIn
from app.services.learning_service import LearningService


def _naive(value):
    if value is None:
        return None
    return value.replace(tzinfo=None) if value.tzinfo else value


class ReviewService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repo = LearningRepo(db)
        self.events = EventEmitter(db)

    # ---- 错题本 ----
    async def list_errors(self, user_id: str, mastered: bool | None = None) -> dict:
        rows = await self.repo.list_errors(user_id, mastered)
        items = []
        for error in rows:
            item = await self.repo.get_item(error.item_id)
            items.append(self._error_out(error, item))
        return {"items": items, "total": len(items)}

    async def master_error(self, user_id: str, error_id: str) -> dict:
        error = await self.repo.get_error_by_id(error_id)
        if not error or error.user_id != user_id:
            raise NotFoundError("错题不存在")
        if not error.mastered:
            error.mastered = True
            await self.events.emit(
                "error.mastered", user_id, {"itemId": error.item_id, "errorId": error.id}
            )
            await self.db.flush()
        item = await self.repo.get_item(error.item_id)
        return self._error_out(error, item)

    async def delete_error(self, user_id: str, error_id: str) -> dict:
        error = await self.repo.get_error_by_id(error_id)
        if not error or error.user_id != user_id:
            raise NotFoundError("错题不存在")
        await self.db.delete(error)
        await self.db.flush()
        return {"deleted": error_id}

    # ---- 复习计划 ----
    async def queue(self, user_id: str) -> dict:
        rows = await self.repo.list_progress(user_id)
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        items = []
        for progress in rows:
            if progress.mastered or _naive(progress.due_at) is None or _naive(progress.due_at) > now:
                continue
            item = await self.repo.get_item(progress.item_id)
            if not item:
                continue
            items.append(
                {
                    "itemId": item.id,
                    "type": item.type,
                    "en": item.en,
                    "zh": item.zh,
                    "phonetic": item.phonetic,
                    "level": progress.level,
                    "dueAt": progress.due_at.isoformat(),
                }
            )
        return {"items": items, "total": len(items)}

    async def submit_answer(self, user_id: str, data: ReviewAnswerIn) -> dict:
        item = await self.repo.get_item(data.item_id)
        if not item:
            raise NotFoundError("内容项不存在")

        progress = await self.repo.get_progress(user_id, item.id)
        if not progress:
            progress = await self.repo.new_progress(user_id, item.id)
            await self.repo.add_progress(progress)

        error = await self.repo.get_error(user_id, item.id)
        progress.seen += 1
        progress.last_at = utcnow()
        if data.correct:
            progress.correct += 1
            progress.streak += 1
            progress.level += 1
            progress.due_at = LearningService._due_at(progress.level)
            if progress.streak >= 3:
                progress.mastered = True
            if error and progress.streak >= 3:
                newly_mastered = not error.mastered
                error.mastered = True
                if newly_mastered:
                    await self.events.emit(
                        "error.mastered", user_id, {"itemId": item.id, "source": "review"}
                    )
        else:
            progress.wrong += 1
            progress.streak = 0
            progress.mastered = False
            progress.level = max(0, progress.level - 1)
            progress.due_at = LearningService._due_at(1)
            await self._upsert_error(user_id, item, error, data.wrong_answer)

        log = await self.repo.get_study_log(user_id)
        if not log:
            log = await self.repo.new_study_log(user_id)
            await self.repo.add_study_log(log)
        log.practice += 1
        log.reviews += 1
        log.correct += 1 if data.correct else 0
        log.wrong += 0 if data.correct else 1
        if data.seconds:
            log.seconds += data.seconds

        await self.events.emit(
            "answer.submitted",
            user_id,
            {"itemId": item.id, "correct": data.correct, "mode": "review"},
        )
        await self.db.flush()
        return {"itemId": item.id, "correct": data.correct, "progress": LearningService._progress_out(progress)}

    async def complete(self, user_id: str, data: ReviewCompleteIn) -> dict:
        if data.correct > data.reviewed:
            raise ValidationError("correct 不能大于 reviewed")
        accuracy = round(data.correct / data.reviewed * 100) if data.reviewed else 0
        log = await self.repo.get_study_log(user_id)
        if not log:
            log = await self.repo.new_study_log(user_id)
            await self.repo.add_study_log(log)
        if data.duration_seconds:
            log.seconds += data.duration_seconds
        await self.events.emit(
            "review.completed",
            user_id,
            {
                "reviewed": data.reviewed,
                "correct": data.correct,
                "accuracy": accuracy,
                "durationSeconds": data.duration_seconds,
            },
        )
        await self.db.flush()
        return {"reviewed": data.reviewed, "correct": data.correct, "accuracy": accuracy}

    async def _upsert_error(
        self,
        user_id: str,
        item,
        error: ErrorItem | None,
        wrong_answer: str | None,
    ) -> ErrorItem:
        if not error:
            error = ErrorItem(
                user_id=user_id,
                item_id=item.id,
                wrong_answer=wrong_answer or "",
                correct_answer=item.en,
                count=0,
                last_at=utcnow(),
                source_lesson=item.lesson_id,
                mastered=False,
            )
            await self.repo.add_error(error)
        error.count += 1
        error.wrong_answer = wrong_answer or ""
        error.correct_answer = item.en
        error.last_at = utcnow()
        error.source_lesson = item.lesson_id
        error.mastered = False
        return error

    @staticmethod
    def _error_out(error: ErrorItem, item) -> dict:
        return {
            "id": error.id,
            "itemId": error.item_id,
            "type": item.type if item else None,
            "en": item.en if item else error.correct_answer,
            "zh": item.zh if item else None,
            "wrongAnswer": error.wrong_answer,
            "correctAnswer": error.correct_answer,
            "count": error.count,
            "sourceLesson": error.source_lesson,
            "mastered": error.mastered,
            "lastAt": error.last_at.isoformat() if error.last_at else None,
        }
