"""流量埋点请求模型。"""
from typing import Literal

from pydantic import BaseModel, Field


class TrackIn(BaseModel):
    """客户端只可上报匿名访问；登录/注册由后端认证成功后记录，不接受伪造。"""

    event: Literal["page_view"]
    visitor_id: str = Field(min_length=1, max_length=64)
    path: str | None = Field(default=None, max_length=255)
