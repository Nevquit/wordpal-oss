"""教材层级的数据访问：教材/单元/课程/课文/内容项。"""
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ContentItem, Lesson, Textbook, Text, Unit


class TextbookRepo:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def list_books(self) -> list[Textbook]:
        result = await self.db.execute(select(Textbook).order_by(Textbook.created_at))
        return list(result.scalars().all())

    async def get_book(self, book_id: str) -> Textbook | None:
        return await self.db.get(Textbook, book_id)

    async def add_book(self, book: Textbook) -> Textbook:
        self.db.add(book)
        await self.db.flush()
        return book

    async def delete_book(self, book: Textbook) -> None:
        # 手动级联删除（兼容 SQLite 外键未开启的场景）
        units = await self.list_units(book.id)
        for u in units:
            await self.delete_unit(u)
        await self.db.delete(book)
        await self.db.flush()

    async def list_units(self, book_id: str) -> list[Unit]:
        result = await self.db.execute(
            select(Unit).where(Unit.textbook_id == book_id).order_by(Unit.position, Unit.created_at)
        )
        return list(result.scalars().all())

    async def get_unit(self, unit_id: str) -> Unit | None:
        return await self.db.get(Unit, unit_id)

    async def add_unit(self, unit: Unit) -> Unit:
        self.db.add(unit)
        await self.db.flush()
        return unit

    async def delete_unit(self, unit: Unit) -> None:
        lessons = await self.list_lessons(unit.id)
        for lesson in lessons:
            await self.delete_lesson(lesson)
        await self.db.delete(unit)
        await self.db.flush()

    async def list_lessons(self, unit_id: str) -> list[Lesson]:
        result = await self.db.execute(
            select(Lesson).where(Lesson.unit_id == unit_id).order_by(Lesson.position, Lesson.created_at)
        )
        return list(result.scalars().all())

    async def get_lesson(self, lesson_id: str) -> Lesson | None:
        return await self.db.get(Lesson, lesson_id)

    async def add_lesson(self, lesson: Lesson) -> Lesson:
        self.db.add(lesson)
        await self.db.flush()
        return lesson

    async def delete_lesson(self, lesson: Lesson) -> None:
        items = await self.list_items(lesson.id)
        for item in items:
            await self.db.delete(item)
        texts = await self.list_texts(lesson.id)
        for text in texts:
            await self.db.delete(text)
        await self.db.delete(lesson)
        await self.db.flush()

    async def list_texts(self, lesson_id: str) -> list[Text]:
        result = await self.db.execute(
            select(Text).where(Text.lesson_id == lesson_id).order_by(Text.position, Text.created_at)
        )
        return list(result.scalars().all())

    async def get_text(self, text_id: str) -> Text | None:
        return await self.db.get(Text, text_id)

    async def add_text(self, text: Text) -> Text:
        self.db.add(text)
        await self.db.flush()
        return text

    async def list_items(self, lesson_id: str, item_type: str | None = None) -> list[ContentItem]:
        stmt = select(ContentItem).where(ContentItem.lesson_id == lesson_id)
        if item_type:
            stmt = stmt.where(ContentItem.type == item_type)
        stmt = stmt.order_by(ContentItem.position, ContentItem.created_at)
        result = await self.db.execute(stmt)
        return list(result.scalars().all())

    async def get_item(self, item_id: str) -> ContentItem | None:
        return await self.db.get(ContentItem, item_id)

    async def add_item(self, item: ContentItem) -> ContentItem:
        self.db.add(item)
        await self.db.flush()
        return item

    async def delete_items_of_text(self, text_id: str) -> None:
        result = await self.db.execute(select(ContentItem).where(ContentItem.text_id == text_id))
        for item in result.scalars().all():
            await self.db.delete(item)
        await self.db.flush()
