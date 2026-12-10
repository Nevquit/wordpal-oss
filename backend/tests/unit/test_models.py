"""数据模型单元测试：建表、字段、默认值、关系键。"""
import pytest
from sqlalchemy import inspect

from app.models import (
    AuditLog, Class, User, Textbook, Unit, Lesson, Text, ContentItem, ImportBatch,
    StudentProgress, ErrorItem, StudyLog, ExamReport, ExamDraft,
    Pet, Wallet, WalletLedger, PetInventory, ShopItem, ProcessedEvent, Outbox,
)

EXPECTED_TABLES = {
    "classes", "users", "audit_logs",
    "textbooks", "units", "lessons", "texts", "content_items", "import_batches",
    "student_progress", "error_items", "study_logs",
    "exam_reports", "exam_drafts",
    "pets", "wallets", "wallet_ledgers", "pet_inventory", "shop_items",
    "processed_events", "event_outbox",
}


@pytest.mark.asyncio
async def test_all_tables_created(engine):
    async with engine.connect() as conn:
        tables = await conn.run_sync(lambda c: set(inspect(c).get_table_names()))
    assert EXPECTED_TABLES.issubset(tables), f"missing: {EXPECTED_TABLES - tables}"


@pytest.mark.asyncio
async def test_user_defaults(db_session):
    u = User(username="tester", password_hash="x", name="测试")
    db_session.add(u)
    await db_session.flush()
    assert u.id, "UUID 主键未生成"
    assert u.role == "user"
    assert u.status == "active"
    assert u.created_at is not None


@pytest.mark.asyncio
async def test_textbook_hierarchy(db_session):
    book = Textbook(title="教材A")
    db_session.add(book)
    await db_session.flush()
    unit = Unit(textbook_id=book.id, title="Unit 1", position=0)
    db_session.add(unit)
    await db_session.flush()
    lesson = Lesson(unit_id=unit.id, title="Lesson 1", position=0)
    db_session.add(lesson)
    await db_session.flush()
    text = Text(lesson_id=lesson.id, title="课文一", position=0)
    db_session.add(text)
    await db_session.flush()
    item = ContentItem(lesson_id=lesson.id, type="word", en="apple", zh="苹果", position=0)
    db_session.add(item)
    await db_session.flush()
    assert item.id and text.id and lesson.id and unit.id and book.id
    assert item.type == "word"


@pytest.mark.asyncio
async def test_unique_constraints(db_session):
    from sqlalchemy.exc import IntegrityError

    db_session.add(User(username="dup", password_hash="x", name="一"))
    await db_session.flush()
    db_session.add(User(username="dup", password_hash="x", name="二"))
    with pytest.raises(IntegrityError):
        await db_session.flush()
    await db_session.rollback()
