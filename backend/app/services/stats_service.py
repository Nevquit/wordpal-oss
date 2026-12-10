"""学习统计：总览、每日趋势、课程掌握度、管理端全员行为汇总。"""
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models import StudyLog, User
from app.repositories import LearningRepo, TextbookRepo
from app.services.learning_service import PRACTICE_TYPES


class StatsService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.learning = LearningRepo(db)
        self.textbooks = TextbookRepo(db)

    async def overview(self, user_id: str) -> dict:
        logs = await self.learning.list_study_logs(user_id)
        progress = await self.learning.list_progress(user_id)
        errors = await self.learning.list_errors(user_id)

        minutes = sum(log.seconds for log in logs) / 60
        correct = sum(log.correct for log in logs)
        wrong = sum(log.wrong for log in logs)
        attempts = correct + wrong
        mastered = sum(1 for p in progress if p.mastered)
        return {
            "minutes": round(minutes),
            "practice": sum(log.practice for log in logs),
            "correct": correct,
            "wrong": wrong,
            "exams": sum(log.exams for log in logs),
            "reviews": sum(log.reviews for log in logs),
            "days": sum(1 for log in logs if log.seconds > 0 or log.practice > 0),
            "accuracy": round(correct / attempts * 100) if attempts else 0,
            "learned": len(progress),
            "mastered": mastered,
            "masteryRate": round(mastered / len(progress) * 100) if progress else 0,
            "errors": len(errors),
            "errorsMastered": sum(1 for e in errors if e.mastered),
        }

    async def trend(self, user_id: str, days: int = 7) -> dict:
        logs = await self.learning.list_study_logs(user_id)
        by_date = {log.date: log for log in logs}
        today = date.today()
        items = []
        for offset in range(days - 1, -1, -1):
            day = today - timedelta(days=offset)
            key = day.isoformat()
            log = by_date.get(key)
            attempts = (log.correct + log.wrong) if log else 0
            items.append(
                {
                    "date": key,
                    "label": key[5:].replace("-", "/"),
                    "minutes": round((log.seconds if log else 0) / 60),
                    "practice": log.practice if log else 0,
                    "reviews": log.reviews if log else 0,
                    "exams": log.exams if log else 0,
                    "accuracy": round(log.correct / attempts * 100) if attempts and log else 0,
                }
            )
        return {"items": items, "days": days}

    async def admin_activity(self, days: int = 7) -> dict:
        """管理端学员行为汇总（数据源 study_logs 全部学员）：概览 + 时间趋势 + 学员排行 + 行为类型分布。"""
        logs = list((await self.db.execute(select(StudyLog))).scalars().all())
        users = {
            u.id: (u.name or u.username)
            for u in (await self.db.execute(select(User))).scalars().all()
            if u.role != "admin"
        }

        # 汇总：仅统计学员（排除管理员账号产生的日志）
        student_logs = [log for log in logs if log.user_id in users]
        total_seconds = sum(log.seconds for log in student_logs)
        total_correct = sum(log.correct for log in student_logs)
        total_wrong = sum(log.wrong for log in student_logs)
        attempts = total_correct + total_wrong
        summary = {
            "students": len(users),
            "activeStudents": len({log.user_id for log in student_logs}),
            "minutes": round(total_seconds / 60),
            "practice": sum(log.practice for log in student_logs),
            "reviews": sum(log.reviews for log in student_logs),
            "exams": sum(log.exams for log in student_logs),
            "attempts": attempts,
            "accuracy": round(total_correct / attempts * 100) if attempts else 0,
        }

        # 时间趋势：按日期聚合全部学员，补齐 N 天
        by_date: dict[str, dict] = {}
        for log in student_logs:
            row = by_date.setdefault(log.date, {"seconds": 0, "practice": 0, "correct": 0,
                                                "wrong": 0, "reviews": 0, "exams": 0})
            for key in row:
                row[key] += getattr(log, key)
        today = date.today()
        trend_items = []
        for offset in range(days - 1, -1, -1):
            key = (today - timedelta(days=offset)).isoformat()
            row = by_date.get(key, {"seconds": 0, "practice": 0, "correct": 0,
                                    "wrong": 0, "reviews": 0, "exams": 0})
            atts = row["correct"] + row["wrong"]
            trend_items.append({
                "date": key, "label": key[5:].replace("-", "/"),
                "minutes": round(row["seconds"] / 60), "practice": row["practice"],
                "reviews": row["reviews"], "exams": row["exams"],
                "accuracy": round(row["correct"] / atts * 100) if atts else 0,
            })

        # 学员排行：按学习时长降序
        per_user: dict[str, dict] = {}
        for log in student_logs:
            row = per_user.setdefault(log.user_id, {"seconds": 0, "correct": 0, "wrong": 0,
                                                    "practice": 0, "reviews": 0, "exams": 0})
            for key in row:
                row[key] += getattr(log, key)
        ranking = []
        for uid, row in per_user.items():
            atts = row["correct"] + row["wrong"]
            ranking.append({
                "userId": uid, "name": users.get(uid, uid),
                "minutes": round(row["seconds"] / 60), "practice": row["practice"],
                "attempts": atts, "accuracy": round(row["correct"] / atts * 100) if atts else 0,
            })
        ranking.sort(key=lambda r: (-r["minutes"], r["name"]))

        return {
            "summary": summary,
            "trend": {"items": trend_items, "days": days},
            "ranking": ranking,
            "distribution": {
                "practice": summary["practice"], "reviews": summary["reviews"],
                "exams": summary["exams"], "correct": total_correct, "wrong": total_wrong,
            },
        }

    async def mastery(self, user_id: str, lesson_id: str | None = None) -> dict:
        progress = {p.item_id: p for p in await self.learning.list_progress(user_id)}
        if lesson_id:
            lesson = await self.textbooks.get_lesson(lesson_id)
            if not lesson:
                raise NotFoundError("课程不存在")
            items = [
                i for i in await self.textbooks.list_items(lesson.id) if i.type in PRACTICE_TYPES
            ]
            total = len(items)
            mastered = sum(1 for i in items if progress.get(i.id) and progress[i.id].mastered)
            return {
                "lessonId": lesson_id,
                "total": total,
                "mastered": mastered,
                "percent": round(mastered / total * 100) if total else 0,
            }
        total = len(progress)
        mastered = sum(1 for p in progress.values() if p.mastered)
        return {
            "total": total,
            "mastered": mastered,
            "percent": round(mastered / total * 100) if total else 0,
        }
