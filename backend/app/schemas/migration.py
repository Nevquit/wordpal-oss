"""本地学习数据迁移请求模型。"""
from typing import Any

from pydantic import BaseModel


class LocalImportIn(BaseModel):
    progress: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    stats: list[dict[str, Any]] = []
    exams: list[dict[str, Any]] = []
    draft: dict[str, Any] | None = None
