"""SQLite 并发配置单测：WAL / busy_timeout / 并发写入。"""
import asyncio

import pytest
from sqlalchemy import text

from app.db.session import SQLITE_BUSY_TIMEOUT_MS, create_db_engine


@pytest.mark.asyncio
async def test_sqlite_pragmas_applied_on_connect(tmp_path):
    eng = create_db_engine("sqlite+aiosqlite:///%s" % (tmp_path / "wordpal.db"))
    try:
        async with eng.connect() as conn:
            mode = (await conn.execute(text("PRAGMA journal_mode"))).scalar()
            timeout = (await conn.execute(text("PRAGMA busy_timeout"))).scalar()
            sync = (await conn.execute(text("PRAGMA synchronous"))).scalar()
        assert mode == "wal", mode
        assert timeout == SQLITE_BUSY_TIMEOUT_MS, timeout
        assert sync == 1, sync  # PRAGMA synchronous=NORMAL
    finally:
        await eng.dispose()


@pytest.mark.asyncio
async def test_concurrent_writes_do_not_lock(tmp_path):
    eng = create_db_engine("sqlite+aiosqlite:///%s" % (tmp_path / "concurrent.db"))
    try:
        async with eng.begin() as conn:
            await conn.execute(text("CREATE TABLE hits (id INTEGER PRIMARY KEY, tag TEXT)"))

        async def write(i):
            async with eng.begin() as conn:
                await conn.execute(text("INSERT INTO hits(tag) VALUES (:tag)"), {"tag": str(i)})

        await asyncio.gather(*(write(i) for i in range(40)))
        async with eng.connect() as conn:
            count = (await conn.execute(text("SELECT COUNT(*) FROM hits"))).scalar()
        assert count == 40
    finally:
        await eng.dispose()
