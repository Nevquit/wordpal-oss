"""到期日必须使用 UTC 日期：本地凌晨不能把当天待复习错排到明天。"""
from datetime import date, datetime, timezone
from unittest.mock import patch

from app.services.learning_service import LearningService


class FixedUTC(datetime):
    @classmethod
    def now(cls, tz=None):
        # 本地已是 12 月 3 日，但 UTC 仍是 12 月 2 日 16:07（东八区凌晨场景）
        return cls(2026, 12, 2, 16, 7, tzinfo=timezone.utc)


def test_due_at_uses_utc_date_at_local_midnight():
    with patch("app.services.learning_service.datetime", FixedUTC):
        due = LearningService._due_at(1)
    assert due.date() == date(2026, 12, 2)
    assert due.tzinfo is timezone.utc
