"""考试组卷、草稿与交卷请求模型。"""
from typing import Any

from pydantic import BaseModel, Field


class ExamPaperIn(BaseModel):
    scope: str = Field(default="lesson", max_length=32)
    target: str | None = None
    count: int = Field(default=10, ge=1, le=60)
    duration: int = Field(default=15, ge=1, le=120)
    pass_line: int = Field(default=60, ge=1, le=100, alias="pass")
    retake: bool = True
    kinds: list[str] = []

    model_config = {"populate_by_name": True}


class ExamDraftUpdateIn(BaseModel):
    answers: dict[str, Any] = {}
    index: int = Field(default=0, ge=0)


class ExamSubmitIn(BaseModel):
    paper_id: str
    answers: dict[str, Any] = {}
    duration_seconds: int = Field(default=0, ge=0)
