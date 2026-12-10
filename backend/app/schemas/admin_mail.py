"""管理后台邮件管理相关 schema。"""
from datetime import datetime
from typing import List

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import OkResponse
from app.schemas.user import EmailBase


class MailConfigIn(BaseModel):
    """管理后台保存 SMTP 配置；password 留空表示保留原密码。"""
    host: str = Field(default="", max_length=255)
    port: int = Field(default=587, ge=1, le=65535)
    user: str = Field(default="", max_length=255)
    password: str = Field(default="", max_length=255)
    sender: str = Field(default="WordPal <noreply@wordpal.local>", max_length=255)
    use_tls: bool = True
    code_ttl_minutes: int = Field(default=5, ge=1, le=1440)
    resend_cooldown_seconds: int = Field(default=60, ge=0, le=3600)
    proxy: str = Field(default="", max_length=255)

    @field_validator("host", "user", "sender", "password", "proxy")
    @classmethod
    def strip_space(cls, v: str) -> str:
        return (v or "").strip()


class MailStatusOut(BaseModel):
    configured: bool
    host: str = ""
    port: int = 587
    user: str = ""
    password_set: bool = False
    sender: str = ""
    use_tls: bool = True
    code_ttl_minutes: int = 5
    resend_cooldown_seconds: int = 60
    proxy: str = ""


class MailTestOut(BaseModel):
    sent: bool
    error: str = ""


class MailCodeOut(BaseModel):
    id: str
    email: str
    purpose: str
    created_at: datetime | None = None
    expires_at: datetime
    used: bool
    attempts: int


class MailCodesOut(BaseModel):
    items: List[MailCodeOut]
    total: int
    offset: int
    limit: int


class MailStatusResponse(OkResponse):
    data: MailStatusOut


class MailTestResponse(OkResponse):
    data: MailTestOut


class MailConfigResponse(OkResponse):
    data: MailStatusOut


class MailCodesResponse(OkResponse):
    data: MailCodesOut
