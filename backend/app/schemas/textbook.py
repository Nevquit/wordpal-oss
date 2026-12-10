"""教材、单元、课程、内容项的 Pydantic 模型。"""
from pydantic import BaseModel, Field

VALID_CONTENT_TYPES = {"word", "phrase", "sentence", "text"}


class AccessRequestIn(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class TextbookIn(BaseModel):
    title: str = Field(min_length=1, max_length=128)
    subtitle: str | None = None
    description: str | None = None


class TextbookPatch(BaseModel):
    title: str | None = None
    subtitle: str | None = None
    description: str | None = None
    visible_users: list[str] | None = None


class TextbookOut(BaseModel):
    id: str
    title: str
    subtitle: str | None = None
    description: str | None = None
    visible_users: list[str] = []
    created_at: str | None = None


class UnitIn(BaseModel):
    title: str = Field(min_length=1, max_length=128)
    position: int = 0


class UnitPatch(BaseModel):
    title: str | None = None
    position: int | None = None


class UnitOut(BaseModel):
    id: str
    textbook_id: str
    title: str
    position: int


class LessonIn(BaseModel):
    title: str = Field(min_length=1, max_length=128)
    position: int = 0


class LessonPatch(BaseModel):
    title: str | None = None
    position: int | None = None


class LessonOut(BaseModel):
    id: str
    unit_id: str
    title: str
    position: int


class ItemIn(BaseModel):
    type: str = Field(min_length=1, max_length=16)
    en: str = Field(min_length=1)
    zh: str | None = None
    phonetic: str | None = None
    example: str | None = None
    keywords: dict | None = None
    paragraph_index: int | None = None
    en_paragraph: str | None = None
    zh_paragraph: str | None = None
    position: int = 0

    def normalized_type(self) -> str:
        t = self.type.strip().lower()
        aliases = {"单词": "word", "短语": "phrase", "句子": "sentence", "课文": "text"}
        return aliases.get(t, t)


class ItemPatch(BaseModel):
    en: str | None = None
    zh: str | None = None
    phonetic: str | None = None
    example: str | None = None
    keywords: dict | None = None
    paragraph_index: int | None = None
    en_paragraph: str | None = None
    zh_paragraph: str | None = None
    position: int | None = None


class ItemOut(BaseModel):
    id: str
    lesson_id: str
    text_id: str | None = None
    type: str
    en: str
    zh: str | None = None
    phonetic: str | None = None
    example: str | None = None
    keywords: dict | None = None
    paragraph_index: int | None = None
    en_paragraph: str | None = None
    zh_paragraph: str | None = None
    position: int


class TextbookTreeOut(BaseModel):
    id: str
    title: str
    subtitle: str | None = None
    units: list[dict] = []


class ImportIn(BaseModel):
    """导入教材包：与 admin/importer.js 输出结构兼容。"""

    name: str | None = None
    books: list[dict]
    mode: str = "append"  # append | replace
