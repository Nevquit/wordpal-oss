"""账号、班级、审计、鉴权的请求/响应模型。"""
import re
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator

VALID_ROLES = {"user", "admin"}
VALID_STATUS = {"active", "disabled"}
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_]{2,32}$")


class RegisterIn(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(min_length=1, max_length=64)
    role: str = "user"
    grade: str | None = None
    class_id: str | None = None
    pet_kind: str | None = None
    pet_name: str | None = None

    @field_validator("username")
    @classmethod
    def check_username(cls, v: str) -> str:
        if not USERNAME_PATTERN.match(v):
            raise ValueError("用户名须为 2–32 位字母、数字或下划线")
        return v

    @field_validator("role")
    @classmethod
    def check_role(cls, v: str) -> str:
        if v not in VALID_ROLES:
            raise ValueError("角色须为 user/admin")
        return v


class LoginIn(BaseModel):
    username: str
    password: str


EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class EmailBase(BaseModel):
    email: str = Field(max_length=128)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        v = v.strip().lower()
        if not EMAIL_PATTERN.match(v):
            raise ValueError("邮箱格式不正确")
        return v


class EmailCodeOut(BaseModel):
    """验证码发送结果，不回显验证码明文。"""
    sent: bool = True


class EmailCodeResponse(BaseModel):
    ok: bool = True
    data: EmailCodeOut


class BindEmailConfirmIn(EmailBase):
    code: str = Field(min_length=6, max_length=6)


class ForgotSendIn(EmailBase):
    pass


class ForgotResetIn(EmailBase):
    code: str = Field(min_length=6, max_length=6)
    password: str = Field(min_length=6, max_length=128)


class RefreshIn(BaseModel):
    refresh_token: str


class TokenOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user_id: str
    role: str
    requires_totp: bool = False
    pending_token: str | None = None
    totp_secret: str | None = None
    totp_uri: str | None = None
    recovery_codes: list[str] | None = None


class TotpCodeIn(BaseModel):
    pending_token: str = Field(min_length=1)
    code: str = Field(min_length=6, max_length=10)


class UserOut(BaseModel):
    id: str
    username: str
    name: str
    role: str
    status: str
    grade: str | None = None
    class_id: str | None = None
    pet_kind: str | None = None
    pet_name: str | None = None
    email: str | None = None
    imported_books: list[str] = []
    profile_visibility: str = "public"
    created_at: datetime | None = None

    @field_validator("imported_books", mode="before")
    @classmethod
    def _normalize_imported_books(cls, v):
        return v if isinstance(v, list) else []
    last_login_at: datetime | None = None


class UserCreateIn(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=4, max_length=128)
    name: str = Field(min_length=1, max_length=64)
    role: str = "user"
    grade: str | None = None
    class_id: str | None = None

    @field_validator("role")
    @classmethod
    def check_role(cls, v: str) -> str:
        if v not in VALID_ROLES:
            raise ValueError("角色须为 user/admin")
        return v


class UserPatchIn(BaseModel):
    name: str | None = None
    role: str | None = None
    status: str | None = None
    grade: str | None = None
    class_id: str | None = None

    @field_validator("role")
    @classmethod
    def check_role(cls, v: str | None) -> str | None:
        if v is not None and v not in VALID_ROLES:
            raise ValueError("角色须为 user/admin")
        return v

    @field_validator("status")
    @classmethod
    def check_status(cls, v: str | None) -> str | None:
        if v is not None and v not in VALID_STATUS:
            raise ValueError("状态须为 active/disabled")
        return v


class ResetPasswordIn(BaseModel):
    password: str = Field(min_length=4, max_length=128)


class ClassIn(BaseModel):
    grade: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=64)


class ClassOut(BaseModel):
    id: str
    grade: str
    name: str
    created_at: datetime | None = None


class AuditOut(BaseModel):
    id: str
    operator_id: str | None = None
    target_id: str | None = None
    action: str
    detail: dict[str, Any] | None = None
    created_at: datetime | None = None
