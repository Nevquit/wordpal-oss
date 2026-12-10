"""教材与内容模型：教材→单元→课程→内容项，及导入批次。"""
from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String
from sqlalchemy import Text as SA_Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import UUIDPkMixin, CreatedAtMixin


class Textbook(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "textbooks"

    title: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    subtitle: Mapped[str | None] = mapped_column(String(255), nullable=True)
    description: Mapped[str | None] = mapped_column(SA_Text, nullable=True)
    updated_at: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # 可见学员白名单：空列表=仅管理员可见；"*"=全员可见；列表内学员可读教材与树
    visible_users: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    # 创建者：管理员建的为空（官方），用户投稿入库记为上传者 id
    created_by: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)


class AccessRequest(Base, UUIDPkMixin, CreatedAtMixin):
    """学员向教材作者发送的访问申请（站内消息），作者可授权加入 visible_users。"""

    __tablename__ = "access_requests"

    user_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    textbook_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    reason: Mapped[str | None] = mapped_column(SA_Text, nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending", index=True)
    reviewed_at: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # 交流模块：接收人=教材作者（官方教材无作者则拒绝发送）；姓名快照防改名错乱
    recipient_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    sender_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Unit(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "units"

    textbook_id: Mapped[str] = mapped_column(ForeignKey("textbooks.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class Lesson(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "lessons"

    unit_id: Mapped[str] = mapped_column(ForeignKey("units.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class Text(Base, UUIDPkMixin, CreatedAtMixin):
    """课文段落容器；content_items 中 type=text 的条目指向它。"""

    __tablename__ = "texts"

    lesson_id: Mapped[str] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class ContentItem(Base, UUIDPkMixin, CreatedAtMixin):
    """统一内容项：word/phrase/sentence/text。课文按 paragraph_index 分段落。"""

    __tablename__ = "content_items"

    lesson_id: Mapped[str] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    text_id: Mapped[str | None] = mapped_column(ForeignKey("texts.id", ondelete="CASCADE"), nullable=True, index=True)
    type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    en: Mapped[str] = mapped_column(SA_Text, nullable=False)
    zh: Mapped[str | None] = mapped_column(SA_Text, nullable=True)
    phonetic: Mapped[str | None] = mapped_column(String(128), nullable=True)
    example: Mapped[str | None] = mapped_column(SA_Text, nullable=True)
    keywords: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    paragraph_index: Mapped[int | None] = mapped_column(Integer, nullable=True)
    en_paragraph: Mapped[str | None] = mapped_column(SA_Text, nullable=True)
    zh_paragraph: Mapped[str | None] = mapped_column(SA_Text, nullable=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class ImportBatch(Base, UUIDPkMixin, CreatedAtMixin):
    __tablename__ = "import_batches"

    name: Mapped[str] = mapped_column(String(128), nullable=False)
    books: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_by: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
