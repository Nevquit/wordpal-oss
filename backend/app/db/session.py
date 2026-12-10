"""异步数据库引擎与会话。生产 PostgreSQL，本地/测试可覆盖为 SQLite。"""
from typing import AsyncGenerator

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings

SQLITE_BUSY_TIMEOUT_MS = 5000  # 写锁等待上限，避免 50 人同时答题时报 database is locked


def apply_sqlite_pragmas(dbapi_conn, connection_record=None) -> None:
    """SQLite 每次建连都开 WAL、写等待与适度同步，提升并发写入稳定性。"""
    # SQLAlchemy 传进来的是 AdaptedConnection → aiosqlite.Connection → 原生 sqlite3.Connection。
    raw = getattr(dbapi_conn, "dbapi_connection", dbapi_conn)
    raw = getattr(raw, "_conn", raw)
    cur = raw.cursor()
    try:
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA busy_timeout=%d" % SQLITE_BUSY_TIMEOUT_MS)
        cur.execute("PRAGMA synchronous=NORMAL")  # WAL 下兼顾安全与吞吐
    finally:
        cur.close()


def create_db_engine(url: str):
    """按 URL 创建引擎：SQLite 自动挂上并发优化 PRAGMA，PostgreSQL 不受影响。"""
    connect_args = {}
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    eng = create_async_engine(
        url,
        echo=settings.db_echo,
        pool_pre_ping=True,
        connect_args=connect_args,
    )
    if url.startswith("sqlite"):
        event.listen(eng.sync_engine, "connect", apply_sqlite_pragmas)
    return eng


engine = create_db_engine(settings.database_url)

AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI 依赖：请求级数据库会话。"""
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
