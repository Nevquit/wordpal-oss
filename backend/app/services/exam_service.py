"""考试主流程：随机组卷、服务端判卷、草稿保存、报告与事件写入。"""
import random
import time
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationError
from app.db.mixins import utcnow
from app.events import EventEmitter
from app.models import ContentItem, ErrorItem, ExamReport
from app.repositories import ExamRepo, LearningRepo, TextbookRepo
from app.schemas.exam import ExamDraftUpdateIn, ExamPaperIn, ExamSubmitIn
from app.services.learning_service import LearningService, PRACTICE_TYPES

KIND_TYPES = {
    "listen-word": {"word"},
    "zh-en": {"word", "phrase", "sentence"},
    "listen-phrase": {"phrase"},
    "listen-sentence": {"sentence"},
    "choice": {"word", "phrase", "sentence"},
    "spell": {"word"},
}


class ExamService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repo = ExamRepo(db)
        self.learning = LearningRepo(db)
        self.textbooks = TextbookRepo(db)
        self.events = EventEmitter(db)

    # ---- 组卷 ----
    async def create_paper(self, user_id: str, data: ExamPaperIn) -> dict:
        pool = await self._pool(user_id, data.scope, data.target)
        kinds = data.kinds or list(KIND_TYPES)
        candidates = []
        for item in pool:
            allowed = [k for k in kinds if item.type in KIND_TYPES.get(k, set())]
            if allowed:
                candidates.append((item, random.choice(allowed)))
        if not candidates:
            raise ValidationError("该范围内没有符合题型的题目")

        random.shuffle(candidates)
        selected = candidates[: min(data.count, len(candidates))]
        questions = [
            {
                "id": f"q{i}",
                "itemId": item.id,
                "kind": kind,
                "type": item.type,
                "answer": item.zh if kind == "choice" else item.en,
                "options": self._choice_options(item, pool) if kind == "choice" else None,
                "item": self._item_out(item),
            }
            for i, (item, kind) in enumerate(selected)
        ]
        now_ms = int(time.time() * 1000)
        draft = {
            "paperId": "paper_" + str(uuid.uuid4()),
            "config": {
                "scope": data.scope,
                "target": data.target,
                "count": len(questions),
                "duration": data.duration,
                "pass": data.pass_line,
                "passLine": data.pass_line,
                "retake": data.retake,
                "kinds": data.kinds,
            },
            "questions": questions,
            "answers": {},
            "index": 0,
            "startedAt": now_ms,
            "deadline": now_ms + data.duration * 60_000,
        }
        await self.repo.save_draft(user_id, draft)
        return self._public_draft(draft)

    async def get_draft(self, user_id: str):
        row = await self.repo.get_draft(user_id)
        return self._public_draft(row.draft) if row else None

    async def update_draft(self, user_id: str, data: ExamDraftUpdateIn) -> dict:
        row = await self.repo.get_draft(user_id)
        if not row:
            raise NotFoundError("考试草稿不存在")
        draft = dict(row.draft)
        draft["answers"] = data.answers
        draft["index"] = data.index
        await self.repo.save_draft(user_id, draft)
        return self._public_draft(draft)

    async def delete_draft(self, user_id: str) -> dict:
        await self.repo.delete_draft(user_id)
        return {"deleted": True}

    # ---- 交卷 ----
    async def submit(self, user_id: str, data: ExamSubmitIn) -> dict:
        row = await self.repo.get_draft(user_id)
        if not row or row.draft.get("paperId") != data.paper_id:
            raise NotFoundError("考试草稿不存在或已交卷")
        draft = row.draft
        questions = draft.get("questions") or []
        if not questions:
            raise ValidationError("试卷没有题目")

        results = []
        by_type = {}
        correct_count = 0
        for question in questions:
            answer = data.answers.get(question["id"], "")
            correct = self._is_correct(question, answer)
            await self._record_answer(user_id, question, answer, correct)
            if correct:
                correct_count += 1
            bucket = by_type.setdefault(question["kind"], {"total": 0, "correct": 0})
            bucket["total"] += 1
            if correct:
                bucket["correct"] += 1
            results.append(
                {
                    "id": question["id"],
                    "kind": question["kind"],
                    "type": question["type"],
                    "prompt": question["item"]["en"],
                    "zh": question["item"].get("zh"),
                    "answer": question["answer"],
                    "userAnswer": answer,
                    "correct": correct,
                }
            )

        total = len(questions)
        score = round(correct_count / total * 100)
        pass_line = int(draft["config"].get("pass", 60))
        weak = sorted(
            (
                {"kind": kind, "rate": round(b["correct"] / b["total"] * 100)}
                for kind, b in by_type.items()
            ),
            key=lambda x: x["rate"],
        )[:3]
        report_payload = {
            "config": draft["config"],
            "total": total,
            "correct": correct_count,
            "score": score,
            "pass": pass_line,
            "retake": draft["config"].get("retake", True),
            "durationSec": data.duration_seconds,
            "results": results,
            "byType": by_type,
            "weak": weak,
        }
        report = ExamReport(
            user_id=user_id,
            scope=draft["config"].get("scope", "lesson"),
            score=score,
            pass_line=pass_line,
            duration_seconds=data.duration_seconds,
            correct=correct_count,
            total=total,
            report=report_payload,
        )
        await self.repo.add_report(report)

        log = await self.learning.get_study_log(user_id)
        if not log:
            log = await self.learning.new_study_log(user_id)
            await self.learning.add_study_log(log)
        log.exams += 1
        log.practice += total
        log.correct += correct_count
        log.wrong += total - correct_count
        if data.duration_seconds:
            log.seconds += data.duration_seconds

        await self.events.emit(
            "exam.submitted",
            user_id,
            {
                "score": score,
                "pass": score >= pass_line,
                "passLine": pass_line,
                "total": total,
                "correct": correct_count,
            },
        )
        await self.repo.delete_draft(user_id)
        await self.db.flush()
        return {"id": report.id, **report_payload}

    # ---- 报告 ----
    async def list_reports(self, user_id: str) -> dict:
        rows = await self.repo.list_reports(user_id)
        return {
            "items": [
                {
                    "id": r.id,
                    "scope": r.scope,
                    "score": r.score,
                    "passLine": r.pass_line,
                    "correct": r.correct,
                    "total": r.total,
                    "durationSeconds": r.duration_seconds,
                    "createdAt": r.created_at.isoformat() if r.created_at else None,
                }
                for r in rows
            ],
            "total": len(rows),
        }

    async def get_report(self, user_id: str, report_id: str) -> dict:
        report = await self.repo.get_report(user_id, report_id)
        if not report:
            raise NotFoundError("考试报告不存在")
        return {"id": report.id, **report.report}

    # ---- 内部工具 ----
    async def _pool(self, user_id: str, scope: str, target: str | None) -> list[ContentItem]:
        items = []
        if scope == "lesson":
            lesson = await self.textbooks.get_lesson(target or "")
            if not lesson:
                raise NotFoundError("课程不存在")
            items = await self.textbooks.list_items(lesson.id)
        elif scope == "unit":
            unit = await self.textbooks.get_unit(target or "")
            if not unit:
                raise NotFoundError("单元不存在")
            for lesson in await self.textbooks.list_lessons(unit.id):
                items.extend(await self.textbooks.list_items(lesson.id))
        elif scope == "book":
            book = await self.textbooks.get_book(target or "")
            if not book:
                raise NotFoundError("教材不存在")
            for unit in await self.textbooks.list_units(book.id):
                for lesson in await self.textbooks.list_lessons(unit.id):
                    items.extend(await self.textbooks.list_items(lesson.id))
        elif scope == "errors":
            errors = await self.learning.list_errors(user_id, mastered=False)
            for error in errors:
                item = await self.learning.get_item(error.item_id)
                if item:
                    items.append(item)
        else:
            raise ValidationError("scope 须为 lesson/unit/book/errors")
        return [i for i in items if i.type in PRACTICE_TYPES]

    @staticmethod
    def _choice_options(item: ContentItem, pool: list[ContentItem]) -> list[str]:
        options = [item.zh or ""]
        others = [i.zh for i in pool if i.id != item.id and i.zh and i.zh != item.zh]
        random.shuffle(others)
        for zh in others:
            if len(options) >= 4:
                break
            if zh not in options:
                options.append(zh)
        random.shuffle(options)
        return options

    @staticmethod
    def _is_correct(question: dict, answer) -> bool:
        if question["kind"] == "choice":
            try:
                index = int(answer)
            except (TypeError, ValueError):
                return False
            options = question.get("options") or []
            return 0 <= index < len(options) and options[index] == question["answer"]
        expected = str(question["answer"] or "").strip().lower()
        actual = str(answer or "").strip().lower()
        if question["type"] == "sentence":
            import re

            clean = lambda s: re.sub(r"[^\w\s]", "", s).strip()
            return clean(expected) == clean(actual)
        return expected == actual

    async def _record_answer(self, user_id: str, question: dict, answer, correct: bool) -> None:
        item = await self.learning.get_item(question["itemId"])
        if not item:
            return
        progress = await self.learning.get_progress(user_id, item.id)
        if not progress:
            progress = await self.learning.new_progress(user_id, item.id)
            await self.learning.add_progress(progress)
        progress.seen += 1
        progress.last_at = utcnow()
        if correct:
            progress.correct += 1
            progress.streak += 1
            progress.level += 1
            progress.due_at = LearningService._due_at(progress.level)
            if progress.streak >= 3:
                progress.mastered = True
        else:
            progress.wrong += 1
            progress.streak = 0
            progress.mastered = False
            progress.level = max(0, progress.level - 1)
            progress.due_at = LearningService._due_at(1)
            error = await self.learning.get_error(user_id, item.id)
            if not error:
                error = ErrorItem(
                    user_id=user_id,
                    item_id=item.id,
                    correct_answer=item.en,
                    count=0,
                    last_at=utcnow(),
                    source_lesson=question["item"].get("lessonId"),
                    mastered=False,
                )
                await self.learning.add_error(error)
            error.wrong_answer = str(answer or "")
            error.correct_answer = item.en
            error.count += 1
            error.last_at = utcnow()
            error.source_lesson = question["item"].get("lessonId")
            error.mastered = False

    @staticmethod
    def _item_out(item: ContentItem) -> dict:
        return {
            "id": item.id,
            "lessonId": item.lesson_id,
            "type": item.type,
            "en": item.en,
            "zh": item.zh,
            "phonetic": item.phonetic,
            "example": item.example,
        }

    @staticmethod
    def _public_draft(draft: dict) -> dict:
        questions = [
            {k: v for k, v in q.items() if k != "answer"} for q in draft.get("questions", [])
        ]
        return {
            "paperId": draft.get("paperId"),
            "config": draft.get("config"),
            "questions": questions,
            "answers": draft.get("answers", {}),
            "index": draft.get("index", 0),
            "startedAt": draft.get("startedAt"),
            "deadline": draft.get("deadline"),
            "total": len(questions),
        }
