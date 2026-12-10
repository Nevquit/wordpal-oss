"""独立暂存库：用户上传的教材原文先落这里，人工审核通过后才并入主库。

与主库物理隔离，使用独立 SQLite 文件（默认 /data/submissions.db，本地 ./submissions.db）。
不进主库 Alembic 迁移链：该库结构简单、由本模块在启动时建表。
"""
import os
from typing import AsyncGenerator

from sqlalchemy import JSON, String, event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import UUIDPkMixin, CreatedAtMixin
from app.db.session import apply_sqlite_pragmas


class Submission(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "submissions"

    owner_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending", index=True)
    visibility: Mapped[str] = mapped_column(String(16), nullable=False, default="public")
    agreement_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    reviewed_at: Mapped[str | None] = mapped_column(String(32), nullable=True)


def default_submissions_url() -> str:
    """生产容器数据卷在 /data，本地开发退回项目目录。"""
    data_dir = "/data" if os.path.isdir("/data") else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return "sqlite+aiosqlite:///" + os.path.join(data_dir, "submissions.db").replace("\\", "/")


SUBMISSIONS_URL = os.environ.get("SUBMISSIONS_DB_URL") or default_submissions_url()


def create_submissions_engine(url: str = None):
    eng = create_async_engine(
        url or SUBMISSIONS_URL,
        connect_args={"check_same_thread": False} if (url or SUBMISSIONS_URL).startswith("sqlite") else {},
        pool_pre_ping=True,
    )
    if (url or SUBMISSIONS_URL).startswith("sqlite"):
        event.listen(eng.sync_engine, "connect", apply_sqlite_pragmas)
    return eng


submissions_engine = create_submissions_engine()
SubmissionsSessionLocal = async_sessionmaker(submissions_engine, expire_on_commit=False, class_=AsyncSession)


async def init_submissions() -> None:
    async with submissions_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all, tables=[Submission.__table__])
        # 老库兼容：已存在的 submissions.db 没有 visibility 列时补列（默认 public）。
        def _ensure_columns(sync_conn):
            cols = {r[1] for r in sync_conn.exec_driver_sql("PRAGMA table_info(submissions)").fetchall()}
            if "visibility" not in cols:
                sync_conn.exec_driver_sql(
                    "ALTER TABLE submissions ADD COLUMN visibility VARCHAR(16) NOT NULL DEFAULT 'public'"
                )
        await conn.run_sync(_ensure_columns)


async def get_submissions_db() -> AsyncGenerator[AsyncSession, None]:
    async with SubmissionsSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
