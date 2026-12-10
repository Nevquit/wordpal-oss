"""错题本与复习计划请求模型。"""
from pydantic import BaseModel, Field


class ReviewAnswerIn(BaseModel):
    item_id: str
    correct: bool
    wrong_answer: str | None = None
    seconds: int = Field(default=0, ge=0)


class ReviewCompleteIn(BaseModel):
    reviewed: int = Field(default=0, ge=0)
    correct: int = Field(default=0, ge=0)
    duration_seconds: int = Field(default=0, ge=0)
