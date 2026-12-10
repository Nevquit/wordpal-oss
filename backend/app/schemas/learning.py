"""练习会话与答题请求模型。"""
from pydantic import BaseModel, Field


class SessionStartIn(BaseModel):
    lesson_id: str
    mode: str = Field(default="dictation", max_length=32)
    item_ids: list[str] | None = None
    limit: int | None = Field(default=None, ge=1, le=100)


class AnswerIn(BaseModel):
    item_id: str
    correct: bool
    wrong_answer: str | None = None
    seconds: int = Field(default=0, ge=0)


class SessionCompleteIn(BaseModel):
    duration_seconds: int = Field(default=0, ge=0)
