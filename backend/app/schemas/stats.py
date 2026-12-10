"""统计查询参数。"""
from pydantic import BaseModel, Field


class TrendQuery(BaseModel):
    days: int = Field(default=7, ge=1, le=90)
