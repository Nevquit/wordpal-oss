"""站外学习市场请求/响应模型。"""
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator


class LinkIn(BaseModel):
    subject: str = Field(min_length=1, max_length=32)
    title: str = Field(min_length=1, max_length=128)
    url: str = Field(min_length=1, max_length=512)
    description: str = Field(default="", max_length=500)

    @field_validator("subject", "title")
    @classmethod
    def strip_text(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("不能为空")
        return v

    @field_validator("url")
    @classmethod
    def check_url(cls, v: str) -> str:
        v = v.strip()
        parsed = urlparse(v)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError("只支持 http(s) 外链")
        return v


class LinkOut(BaseModel):
    id: str
    subject: str
    title: str
    url: str
    description: str


class GroupedLinks(BaseModel):
    groups: list[dict]
