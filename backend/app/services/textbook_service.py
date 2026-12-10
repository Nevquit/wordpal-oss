"""教材业务逻辑：层级 CRUD、树形查询、教材包导入。"""
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError, ValidationError
from app.models import AccessRequest, ContentItem, ImportBatch, Lesson, Textbook, Text, Unit, User
from app.repositories import TextbookRepo
from app.schemas.textbook import (
    ItemIn,
    ItemPatch,
    LessonIn,
    LessonPatch,
    TextbookIn,
    TextbookPatch,
    UnitIn,
    UnitPatch,
)


class TextbookService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repo = TextbookRepo(db)

    # ---- 教材 ----
    async def list_books(self, viewer_id: str | None = None) -> list[Textbook]:
        """viewer_id=None 返回全部（管理员）；否则仅返回授权给该学员的教材。"""
        books = await self.repo.list_books()
        if viewer_id is None:
            return books
        return [b for b in books
                if "*" in (b.visible_users or []) or viewer_id in set(b.visible_users or [])]

    async def filter_imported_ids(self, ids, role: str, viewer_id: str | None) -> tuple[list[str], list[str]]:
        """过滤「我的教材」云端 ID：服务端存在但当前用户无权看的教材剔除。

        本地教材（不在服务端 textbooks 表里的 ID）不受授权约束，保留；
        管理员（viewer_id=None）看全部，不过滤。返回 (保留 ID, 被撤销 ID)：
        被撤销 ID 供客户端精确清理本地缓存，且不会误伤本地自建教材。
        """
        result = [str(x) for x in (ids or []) if str(x)]
        if viewer_id is None:
            return result, []
        books = await self.repo.list_books()
        allowed = {b.id for b in books
                   if "*" in (b.visible_users or []) or viewer_id in set(b.visible_users or [])}
        server_ids = {b.id for b in books}
        kept = [x for x in result if x not in server_ids or x in allowed]
        revoked = [x for x in result if x in server_ids and x not in allowed]
        return kept, revoked

    async def get_book(self, book_id: str, viewer_id: str | None = None) -> Textbook:
        book = await self.repo.get_book(book_id)
        if not book:
            raise NotFoundError("教材不存在")
        if viewer_id is not None and "*" not in (book.visible_users or []) and viewer_id not in set(book.visible_users or []):
            raise ForbiddenError("无权访问该教材")
        return book

    async def user_labels(self) -> dict[str, str]:
        """用户 ID → 显示名（管理员标官方），供看板/目录标注来源与可见学员。"""
        from sqlalchemy import select

        return {
            u.id: ("官方" if u.role == "admin" else (u.name or u.username))
            for u in (await self.db.execute(select(User))).scalars().all()
        }

    @staticmethod
    def owner_label(created_by: str | None, labels: dict[str, str]) -> str:
        """教材来源标签：仅 created_by 为空（官方/管理员导入）时标『官方』；
        created_by 指向已注销用户时标『已注销用户』，避免把用户投稿误标为官方。"""
        if not created_by:
            return "官方"
        return labels.get(created_by) or "已注销用户"

    async def catalog(self, viewer_id: str | None = None) -> list[dict]:
        """目录：返回全部教材 + owner/公私/当前用户可否访问（不改变内容授权过滤）。"""
        books = await self.repo.list_books()
        owners = await self.user_labels()
        rows = []
        for b in books:
            vu = set(b.visible_users or [])
            public = "*" in vu
            rows.append({
                "id": b.id, "title": b.title, "subtitle": b.subtitle,
                "description": b.description,
                "visibility": "public" if public else "private",
                "accessible": viewer_id is None or public or viewer_id in vu,
                "owner_label": self.owner_label(b.created_by, owners),
            })
        return rows

    async def request_access(self, user_id: str, book_id: str, reason: str | None) -> AccessRequest:
        from datetime import datetime, timezone
        from sqlalchemy import select

        book = await self.repo.get_book(book_id)
        if not book:
            raise NotFoundError("教材不存在")
        if "*" in (book.visible_users or []) or user_id in set(book.visible_users or []):
            raise ValidationError("你已可访问该教材，无需申请")
        # 官方教材（created_by 为空或作者是管理员）不发申请
        author = None
        if book.created_by:
            author = (await self.db.execute(select(User).where(User.id == book.created_by))).scalar_one_or_none()
        if not author or author.role == "admin":
            raise ValidationError("官方教材暂不支持申请访问")
        sender = (await self.db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
        sender_name = (sender.name or sender.username) if sender else None

        # 同一人对同一本教材只保留一条消息，避免重复打扰作者
        dup = (await self.db.execute(
            select(AccessRequest).where(
                AccessRequest.user_id == user_id,
                AccessRequest.textbook_id == book_id,
            )
        )).scalars().first()
        if dup:
            raise ValidationError("你已向该作者发送过申请，请等待处理")

        req = AccessRequest(
            user_id=user_id, textbook_id=book_id, reason=reason, status="pending",
            recipient_id=book.created_by, sender_name=sender_name, is_read=False,
        )
        self.db.add(req)
        await self.db.flush()
        return req

    async def my_requests(self, user_id: str) -> dict:
        """申请者视角：返回自己发出的全部访问申请及处理状态，供前端提示结果。"""
        from sqlalchemy import select

        reqs = (await self.db.execute(
            select(AccessRequest).where(AccessRequest.user_id == user_id)
            .order_by(AccessRequest.created_at.desc())
        )).scalars().all()
        titles = {b.id: b.title for b in await self.repo.list_books()}
        labels = await self.user_labels()
        items = [{
            "id": r.id,
            "textbook_id": r.textbook_id,
            "book_title": titles.get(r.textbook_id, ""),
            "author_name": self.owner_label(r.recipient_id, labels) if r.recipient_id else "官方",
            "reason": r.reason,
            "status": r.status,
            "reviewed_at": r.reviewed_at,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        } for r in reqs]
        return {"items": items}

    async def inbox(self, user_id: str) -> dict:
        """作者收件箱：只返回发给自己的申请消息，含未读数。"""
        from sqlalchemy import select

        reqs = (await self.db.execute(
            select(AccessRequest).where(AccessRequest.recipient_id == user_id)
            .order_by(AccessRequest.created_at.desc())
        )).scalars().all()
        titles = {b.id: b.title for b in await self.repo.list_books()}
        items = [{
            "id": r.id,
            "sender_id": r.user_id,
            "sender_name": r.sender_name or r.user_id,
            "textbook_id": r.textbook_id,
            "book_title": titles.get(r.textbook_id, ""),
            "reason": r.reason,
            "status": r.status,
            "is_read": bool(r.is_read),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        } for r in reqs]
        return {"items": items, "unread": sum(1 for i in items if not i["is_read"])}

    async def mark_read(self, user_id: str, req_id: str) -> AccessRequest:
        req = await self._owned_message(user_id, req_id)
        req.is_read = True
        await self.db.flush()
        return req

    async def mark_all_read(self, user_id: str) -> int:
        from sqlalchemy import select

        reqs = (await self.db.execute(
            select(AccessRequest).where(
                AccessRequest.recipient_id == user_id,
                AccessRequest.is_read.is_(False),
            )
        )).scalars().all()
        for r in reqs:
            r.is_read = True
        await self.db.flush()
        return len(reqs)

    async def authorize(self, user_id: str, req_id: str) -> AccessRequest:
        """作者在消息里同意授权：申请人加入 visible_users，可导入该教材。"""
        from datetime import datetime, timezone

        req = await self._owned_message(user_id, req_id)
        book = await self.repo.get_book(req.textbook_id)
        if not book:
            raise NotFoundError("教材不存在")
        users = list(book.visible_users or [])
        if req.user_id not in users:
            users.append(req.user_id)
        book.visible_users = users
        req.status = "approved"
        req.reviewed_at = datetime.now(timezone.utc).isoformat()
        req.is_read = True
        await self.db.flush()
        return req

    async def _owned_message(self, user_id: str, req_id: str) -> AccessRequest:
        req = await self.db.get(AccessRequest, req_id)
        if not req:
            raise NotFoundError("消息不存在")
        if req.recipient_id != user_id:
            raise ForbiddenError("只能处理发给自己的消息")
        return req

    async def list_access_requests(self) -> list[dict]:
        from sqlalchemy import select

        result = await self.db.execute(select(AccessRequest).order_by(AccessRequest.created_at))
        reqs = result.scalars().all()
        owners = {u.id: (u.name or u.username) for u in (await self.db.execute(select(User))).scalars().all()}
        titles = {b.id: b.title for b in await self.repo.list_books()}
        return [{
            "id": r.id, "user_id": r.user_id, "user_name": owners.get(r.user_id, r.user_id),
            "textbook_id": r.textbook_id, "book_title": titles.get(r.textbook_id, ""),
            "reason": r.reason, "status": r.status,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        } for r in reqs]

    async def approve_access(self, req_id: str, operator_id: str | None = None) -> AccessRequest:
        from datetime import datetime, timezone

        req = await self.db.get(AccessRequest, req_id)
        if not req:
            raise NotFoundError("申请不存在")
        book = await self.repo.get_book(req.textbook_id)
        if not book:
            raise NotFoundError("教材不存在")
        users = list(book.visible_users or [])
        if req.user_id not in users:
            users.append(req.user_id)
        book.visible_users = users
        req.status = "approved"
        req.reviewed_at = datetime.now(timezone.utc).isoformat()
        await self.db.flush()
        return req

    async def create_book(self, data: TextbookIn, created_by: str | None = None) -> Textbook:
        payload = data.model_dump()
        payload["created_by"] = created_by
        return await self.repo.add_book(Textbook(**payload))

    async def patch_book(self, book_id: str, data: TextbookPatch) -> Textbook:
        book = await self.get_book(book_id)
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(book, key, value)
        await self.db.flush()
        return book

    async def delete_book(self, book_id: str) -> None:
        await self.repo.delete_book(await self.get_book(book_id))

    async def book_tree(self, book_id: str, viewer_id: str | None = None) -> dict:
        book = await self.get_book(book_id, viewer_id=viewer_id)
        units_out = []
        for u in await self.repo.list_units(book.id):
            lessons_out = []
            for lesson in await self.repo.list_lessons(u.id):
                texts_out = []
                for text in await self.repo.list_texts(lesson.id):
                    paras = [
                        {"en": it.en_paragraph or it.en, "zh": it.zh_paragraph or it.zh or ""}
                        for it in await self.repo.list_items(lesson.id, "text")
                        if it.text_id == text.id
                    ]
                    paras.sort(key=lambda p: 0)
                    texts_out.append({"id": text.id, "title": text.title, "paragraphs": paras})
                groups = {}
                for item in await self.repo.list_items(lesson.id):
                    if item.type == "text":
                        continue
                    groups.setdefault(item.type, []).append(self._item_out(item))
                lessons_out.append(
                    {
                        "id": lesson.id,
                        "title": lesson.title,
                        "position": lesson.position,
                        "words": groups.get("word", []),
                        "phrases": groups.get("phrase", []),
                        "sentences": groups.get("sentence", []),
                        "texts": texts_out,
                    }
                )
            units_out.append({"id": u.id, "title": u.title, "position": u.position, "lessons": lessons_out})
        return {
            "id": book.id,
            "title": book.title,
            "subtitle": book.subtitle,
            "units": units_out,
        }

    # ---- 单元 ----
    async def list_units(self, book_id: str, viewer_id: str | None = None) -> list[Unit]:
        await self.get_book(book_id, viewer_id=viewer_id)
        return await self.repo.list_units(book_id)

    async def create_unit(self, book_id: str, data: UnitIn) -> Unit:
        await self.get_book(book_id)
        return await self.repo.add_unit(Unit(textbook_id=book_id, **data.model_dump()))

    async def patch_unit(self, unit_id: str, data: UnitPatch) -> Unit:
        unit = await self._get_unit(unit_id)
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(unit, key, value)
        await self.db.flush()
        return unit

    async def delete_unit(self, unit_id: str) -> None:
        await self.repo.delete_unit(await self._get_unit(unit_id))

    async def _get_unit(self, unit_id: str) -> Unit:
        unit = await self.repo.get_unit(unit_id)
        if not unit:
            raise NotFoundError("单元不存在")
        return unit

    # ---- 课程 ----
    async def list_lessons(self, unit_id: str, viewer_id: str | None = None) -> list[Lesson]:
        await self._get_unit(unit_id)
        if viewer_id is not None:
            await self.check_unit_visibility(unit_id, viewer_id)
        return await self.repo.list_lessons(unit_id)

    async def create_lesson(self, unit_id: str, data: LessonIn) -> Lesson:
        await self._get_unit(unit_id)
        return await self.repo.add_lesson(Lesson(unit_id=unit_id, **data.model_dump()))

    async def patch_lesson(self, lesson_id: str, data: LessonPatch) -> Lesson:
        lesson = await self._get_lesson(lesson_id)
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(lesson, key, value)
        await self.db.flush()
        return lesson

    async def delete_lesson(self, lesson_id: str) -> None:
        await self.repo.delete_lesson(await self._get_lesson(lesson_id))

    async def _get_lesson(self, lesson_id: str) -> Lesson:
        lesson = await self.repo.get_lesson(lesson_id)
        if not lesson:
            raise NotFoundError("课程不存在")
        return lesson

    # ---- 可见性反查：由下级 id 找到所属教材并校验授权 ----
    async def check_unit_visibility(self, unit_id: str, viewer_id: str) -> None:
        unit = await self._get_unit(unit_id)
        await self.get_book(unit.textbook_id, viewer_id=viewer_id)

    async def check_lesson_visibility(self, lesson_id: str, viewer_id: str) -> None:
        lesson = await self._get_lesson(lesson_id)
        unit = await self._get_unit(lesson.unit_id)
        await self.get_book(unit.textbook_id, viewer_id=viewer_id)

    # ---- 内容项 ----
    async def list_items(self, lesson_id: str, item_type: str | None = None, viewer_id: str | None = None) -> list[dict]:
        await self._get_lesson(lesson_id)
        if viewer_id is not None:
            await self.check_lesson_visibility(lesson_id, viewer_id)
        return [self._item_out(i) for i in await self.repo.list_items(lesson_id, item_type)]

    async def create_item(self, lesson_id: str, data: ItemIn) -> dict:
        await self._get_lesson(lesson_id)
        item_type = data.normalized_type()
        if item_type not in {"word", "phrase", "sentence", "text"}:
            raise ValidationError("内容类型须为 word/phrase/sentence/text")
        payload = data.model_dump(exclude={"type"})
        item = await self.repo.add_item(
            ContentItem(lesson_id=lesson_id, type=item_type, **payload)
        )
        return self._item_out(item)

    async def patch_item(self, item_id: str, data: ItemPatch) -> dict:
        item = await self.repo.get_item(item_id)
        if not item:
            raise NotFoundError("内容项不存在")
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(item, key, value)
        await self.db.flush()
        return self._item_out(item)

    async def delete_item(self, item_id: str) -> None:
        item = await self.repo.get_item(item_id)
        if not item:
            raise NotFoundError("内容项不存在")
        await self.db.delete(item)
        await self.db.flush()

    @staticmethod
    def _item_out(item: ContentItem) -> dict:
        return {
            "id": item.id,
            "lesson_id": item.lesson_id,
            "text_id": item.text_id,
            "type": item.type,
            "en": item.en,
            "zh": item.zh,
            "phonetic": item.phonetic,
            "example": item.example,
            "keywords": item.keywords,
            "paragraph_index": item.paragraph_index,
            "en_paragraph": item.en_paragraph,
            "zh_paragraph": item.zh_paragraph,
            "position": item.position,
        }

    # ---- 导入 ----
    async def import_books(self, books: list[dict], mode: str = "append", name: str | None = None, created_by: str | None = None) -> dict:
        if not books:
            raise ValidationError("教材包为空")
        if mode == "replace":
            for existing in await self.repo.list_books():
                await self.repo.delete_book(existing)
        stats = {"books": 0, "units": 0, "lessons": 0, "items": 0, "book_ids": []}
        for book_data in books:
            book = await self.repo.add_book(
                Textbook(
                    title=str(book_data.get("title") or "未命名教材"),
                    subtitle=book_data.get("subtitle"),
                    description=book_data.get("description"),
                    created_by=created_by,
                )
            )
            stats["books"] += 1
            stats["book_ids"].append(book.id)
            for unit_data in book_data.get("units") or []:
                unit = await self.repo.add_unit(
                    Unit(textbook_id=book.id, title=str(unit_data.get("title") or "未命名单元"), position=stats["units"])
                )
                stats["units"] += 1
                for lesson_data in unit_data.get("lessons") or []:
                    lesson = await self.repo.add_lesson(
                        Lesson(unit_id=unit.id, title=str(lesson_data.get("title") or "未命名课程"), position=stats["lessons"])
                    )
                    stats["lessons"] += 1
                    for group_key, item_type in (
                        ("words", "word"),
                        ("phrases", "phrase"),
                        ("sentences", "sentence"),
                    ):
                        for item_data in lesson_data.get(group_key) or []:
                            await self.repo.add_item(
                                ContentItem(
                                    lesson_id=lesson.id,
                                    type=item_type,
                                    en=str(item_data.get("en") or ""),
                                    zh=item_data.get("zh"),
                                    phonetic=item_data.get("phonetic"),
                                    example=item_data.get("example"),
                                    keywords=item_data.get("keywords"),
                                    position=stats["items"],
                                )
                            )
                            stats["items"] += 1
                    for text_data in lesson_data.get("texts") or []:
                        text = await self.repo.add_text(
                            Text(lesson_id=lesson.id, title=str(text_data.get("title") or "课文"), position=0)
                        )
                        for idx, para in enumerate(text_data.get("paragraphs") or []):
                            await self.repo.add_item(
                                ContentItem(
                                    lesson_id=lesson.id,
                                    text_id=text.id,
                                    type="text",
                                    en=str(para.get("en") or ""),
                                    zh=para.get("zh") or "",
                                    paragraph_index=idx + 1,
                                    en_paragraph=para.get("en") or "",
                                    zh_paragraph=para.get("zh") or "",
                                    position=stats["items"],
                                )
                            )
                            stats["items"] += 1
        self.db.add(ImportBatch(name=name or "API 导入", books={"books": books}, created_by=created_by))
        await self.db.flush()
        return stats
