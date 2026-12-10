"""把学习端 localStorage 中的历史数据导入服务端，保持幂等。"""
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.mixins import utcnow
from app.models import ErrorItem, ExamReport, StudyLog
from app.repositories import ExamRepo, LearningRepo
from app.schemas.migration import LocalImportIn


def _parse_dt(value) -> datetime | None:
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    text = str(value).replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(text)
    except ValueError:
        return None


class MigrationService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.learning = LearningRepo(db)
        self.exams = ExamRepo(db)

    async def import_local(self, user_id: str, data: LocalImportIn) -> dict:
        result = {
            "progressImported": 0,
            "progressSkipped": 0,
            "errorsImported": 0,
            "errorsSkipped": 0,
            "statsImported": 0,
            "examsImported": 0,
            "examsSkipped": 0,
            "draftImported": False,
        }

        for row in data.progress:
            item_id = str(row.get("itemId") or row.get("item_id") or "")
            item = await self.learning.get_item(item_id) if item_id else None
            if not item:
                result["progressSkipped"] += 1
                continue
            progress = await self.learning.get_progress(user_id, item_id)
            if not progress:
                progress = await self.learning.new_progress(user_id, item_id)
                await self.learning.add_progress(progress)
            progress.level = int(row.get("level") or 0)
            progress.due_at = _parse_dt(row.get("dueAt") or row.get("due_at")) or utcnow()
            progress.seen = int(row.get("seen") or 0)
            progress.correct = int(row.get("correct") or 0)
            progress.wrong = int(row.get("wrong") or 0)
            progress.streak = int(row.get("streak") or 0)
            progress.mastered = bool(row.get("mastered"))
            progress.last_at = _parse_dt(row.get("lastAt") or row.get("last_at"))
            result["progressImported"] += 1

        for row in data.errors:
            item_id = str(row.get("itemId") or row.get("item_id") or "")
            item = await self.learning.get_item(item_id) if item_id else None
            if not item:
                result["errorsSkipped"] += 1
                continue
            error_id = str(row.get("id") or "")
            error = await self.learning.get_error_by_id(error_id) if error_id else None
            if not error or error.user_id != user_id:
                error = await self.learning.get_error(user_id, item_id)
            if not error:
                error = ErrorItem(
                    user_id=user_id,
                    item_id=item_id,
                    correct_answer=str(row.get("correctAnswer") or item.en),
                    count=0,
                    last_at=utcnow(),
                    mastered=False,
                )
                if error_id:
                    error.id = error_id
                await self.learning.add_error(error)
            error.wrong_answer = row.get("wrongAnswer") or row.get("wrong_answer") or ""
            error.correct_answer = row.get("correctAnswer") or row.get("correct_answer") or item.en
            error.count = int(row.get("count") or 1)
            error.last_at = _parse_dt(row.get("lastAt") or row.get("last_at")) or utcnow()
            error.source_lesson = row.get("sourceLesson") or row.get("source_lesson") or item.lesson_id
            error.mastered = bool(row.get("mastered"))
            result["errorsImported"] += 1

        for row in data.stats:
            day = str(row.get("date") or "")
            if len(day) != 10:
                continue
            log = await self.learning.get_study_log(user_id, day)
            if not log:
                log = StudyLog(
                    user_id=user_id,
                    date=day,
                    seconds=0,
                    practice=0,
                    correct=0,
                    wrong=0,
                    reviews=0,
                    exams=0,
                )
                await self.learning.add_study_log(log)
            log.seconds = int(row.get("seconds") or 0)
            log.practice = int(row.get("practice") or 0)
            log.correct = int(row.get("correct") or 0)
            log.wrong = int(row.get("wrong") or 0)
            log.reviews = int(row.get("reviews") or 0)
            log.exams = int(row.get("exams") or 0)
            result["statsImported"] += 1

        existing_reports = await self.exams.list_reports(user_id)
        local_ids = {r.report.get("localId") for r in existing_reports if r.report}
        for row in data.exams:
            local_id = str(row.get("id") or "")
            if local_id and local_id in local_ids:
                result["examsSkipped"] += 1
                continue
            config = row.get("config") or {}
            payload = dict(row)
            payload["localId"] = local_id
            payload.setdefault("score", 0)
            payload.setdefault("correct", 0)
            payload.setdefault("total", 0)
            report = ExamReport(
                user_id=user_id,
                scope=str(config.get("scope") or "lesson"),
                score=float(payload.get("score") or 0),
                pass_line=int(row.get("pass") or config.get("pass") or config.get("passLine") or 60),
                duration_seconds=int(row.get("durationSec") or row.get("duration_seconds") or 0),
                correct=int(payload.get("correct") or 0),
                total=int(payload.get("total") or 0),
                report=payload,
            )
            await self.exams.add_report(report)
            local_ids.add(local_id)
            result["examsImported"] += 1

        if data.draft:
            draft = dict(data.draft)
            draft.setdefault("paperId", "paper_" + str(draft.get("id") or "local"))
            await self.exams.save_draft(user_id, draft)
            result["draftImported"] = True

        await self.db.flush()
        return result
