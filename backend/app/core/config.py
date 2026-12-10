"""环境变量与配置，使用 pydantic-settings 读取。"""
from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=False, extra="ignore"
    )

    # 服务
    app_name: str = "WordPal API"
    api_prefix: str = "/api/v1"
    debug: bool = False

    # 数据库（生产用 postgresql+asyncpg，测试可覆盖为 sqlite+aiosqlite）
    database_url: str = "postgresql+asyncpg://wordpal:wordpal@localhost:5432/wordpal"
    db_echo: bool = False

    # JWT
    secret_key: str = "dev-only-secret-change-me-before-production-32bytes"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7

    # 邮箱验证 / 找回密码：未配置 smtp_host 时发码失败，不回显验证码。
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "WordPal <noreply@wordpal.local>"
    smtp_use_tls: bool = True
    smtp_proxy: str = ""  # 可选 HTTP CONNECT 代理（host:port），SMTP 直连受限时使用
    email_code_ttl_minutes: int = 5
    email_resend_cooldown_seconds: int = 60

    # CORS：四个前端域名（localhost 与 127.0.0.1 都允许，避免同源判定差异导致预检失败）
    cors_origins: List[str] = [
        "http://localhost:8000",
        "http://localhost:8001",
        "http://localhost:8002",
        "http://localhost:8003",
        "http://127.0.0.1:8000",
        "http://127.0.0.1:8001",
        "http://127.0.0.1:8002",
        "http://127.0.0.1:8003",
    ]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
