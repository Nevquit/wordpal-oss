"""Alembic 迁移测试：upgrade 建表、downgrade 回滚。"""
import os
import subprocess
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2]
DB_FILE = BACKEND_DIR / "_test_migration.db"


def run_alembic(*args: str) -> subprocess.CompletedProcess:
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite+aiosqlite:///{DB_FILE.as_posix()}"
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=str(BACKEND_DIR),
        env=env,
        capture_output=True,
        text=True,
    )


def test_alembic_upgrade_and_downgrade():
    if DB_FILE.exists():
        DB_FILE.unlink()
    try:
        up = run_alembic("upgrade", "head")
        assert up.returncode == 0, up.stderr

        import sqlite3

        conn = sqlite3.connect(str(DB_FILE))
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        conn.close()
        assert {
            "users",
            "textbooks",
            "content_items",
            "pets",
            "event_outbox",
            "learning_sessions",
        }.issubset(tables)

        down = run_alembic("downgrade", "base")
        assert down.returncode == 0, down.stderr

        conn = sqlite3.connect(str(DB_FILE))
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        conn.close()
        assert "users" not in tables
    finally:
        if DB_FILE.exists():
            DB_FILE.unlink()
