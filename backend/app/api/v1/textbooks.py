"""教材、单元、课程、内容、导入 API（教师/管理员可写，学生可读）。"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin, get_current_user, get_optional_user
from app.db.session import get_db
from app.models import User
from app.schemas.common import OkResponse
from app.schemas.textbook import (
    AccessRequestIn,
    ImportIn,
    ItemIn,
    ItemPatch,
    LessonIn,
    LessonPatch,
    TextbookIn,
    TextbookPatch,
    UnitIn,
    UnitPatch,
)
from app.services import TextbookService

router = APIRouter(prefix="/textbooks", tags=["textbooks"])


def _viewer_id(user: User | None) -> str | None:
    """访客与管理员看全部目录，普通学员只看授权给自己的内容。"""
    return None if user is None or user.role == "admin" else user.id


@router.get("")
async def list_books(
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    # 管理员/访客看全部（含未授权），学员仅看授权给自己的教材
    service = TextbookService(db)
    viewer_id = _viewer_id(user)
    books = await service.list_books(viewer_id=viewer_id)
    labels = await service.user_labels()
    return [
        {
            "id": b.id, "title": b.title, "subtitle": b.subtitle, "description": b.description,
            "visible_users": list(b.visible_users or []),
            "created_by": b.created_by,
            "owner_label": service.owner_label(b.created_by, labels),
            "visible_user_names": {uid: labels.get(uid, uid) for uid in (b.visible_users or [])},
        }
        for b in books
    ]


@router.post("", status_code=201)
async def create_book(
    data: TextbookIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    b = await TextbookService(db).create_book(data, created_by=operator.id)
    return {"id": b.id, "title": b.title, "subtitle": b.subtitle}


# ---- 教材目录与访问申请（静态路径须先于 /{book_id}）----
@router.get("/catalog")
async def catalog_books(
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    return await TextbookService(db).catalog(viewer_id=_viewer_id(user))


@router.post("/{book_id}/access-request", status_code=201)
async def create_access_request(
    book_id: str,
    data: AccessRequestIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    req = await TextbookService(db).request_access(user.id, book_id, data.reason)
    return {"id": req.id, "status": req.status}


@router.get("/my-requests")
async def my_access_requests(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """申请者查看自己发出的访问申请及处理结果（与作者收件箱互为镜像）。"""
    return await TextbookService(db).my_requests(user.id)


@router.get("/access-requests")
async def list_access_requests(
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    return await TextbookService(db).list_access_requests()


@router.post("/access-requests/{req_id}/approve")
async def approve_access_request(
    req_id: str,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    req = await TextbookService(db).approve_access(req_id, operator.id)
    return {"id": req.id, "status": req.status}


@router.get("/{book_id}/tree")
async def book_tree(
    book_id: str,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    return await TextbookService(db).book_tree(book_id, viewer_id=_viewer_id(user))


@router.get("/{book_id}")
async def get_book(
    book_id: str,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    b = await TextbookService(db).get_book(book_id, viewer_id=_viewer_id(user))
    return {
        "id": b.id, "title": b.title, "subtitle": b.subtitle, "description": b.description,
        "visible_users": list(b.visible_users or []),
    }


@router.patch("/{book_id}")
async def patch_book(
    book_id: str,
    data: TextbookPatch,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    b = await TextbookService(db).patch_book(book_id, data)
    return {
        "id": b.id, "title": b.title, "subtitle": b.subtitle,
        "visible_users": list(b.visible_users or []),
    }


@router.delete("/{book_id}", response_model=OkResponse)
async def delete_book(
    book_id: str,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await TextbookService(db).delete_book(book_id)
    return OkResponse(data={"deleted": book_id})


# ---- 单元 ----
@router.get("/{book_id}/units")
async def list_units(
    book_id: str,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    items = await TextbookService(db).list_units(book_id, viewer_id=_viewer_id(user))
    return [{"id": u.id, "title": u.title, "position": u.position} for u in items]


@router.post("/{book_id}/units", status_code=201)
async def create_unit(
    book_id: str,
    data: UnitIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    u = await TextbookService(db).create_unit(book_id, data)
    return {"id": u.id, "title": u.title, "position": u.position}


@router.patch("/units/{unit_id}")
async def patch_unit(
    unit_id: str,
    data: UnitPatch,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    u = await TextbookService(db).patch_unit(unit_id, data)
    return {"id": u.id, "title": u.title, "position": u.position}


@router.delete("/units/{unit_id}", response_model=OkResponse)
async def delete_unit(
    unit_id: str,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await TextbookService(db).delete_unit(unit_id)
    return OkResponse(data={"deleted": unit_id})


# ---- 课程 ----
@router.get("/units/{unit_id}/lessons")
async def list_lessons(
    unit_id: str,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    items = await TextbookService(db).list_lessons(unit_id, viewer_id=_viewer_id(user))
    return [{"id": l.id, "title": l.title, "position": l.position} for l in items]


@router.post("/units/{unit_id}/lessons", status_code=201)
async def create_lesson(
    unit_id: str,
    data: LessonIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    lesson = await TextbookService(db).create_lesson(unit_id, data)
    return {"id": lesson.id, "title": lesson.title, "position": lesson.position}


@router.patch("/lessons/{lesson_id}")
async def patch_lesson(
    lesson_id: str,
    data: LessonPatch,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    lesson = await TextbookService(db).patch_lesson(lesson_id, data)
    return {"id": lesson.id, "title": lesson.title, "position": lesson.position}


@router.delete("/lessons/{lesson_id}", response_model=OkResponse)
async def delete_lesson(
    lesson_id: str,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await TextbookService(db).delete_lesson(lesson_id)
    return OkResponse(data={"deleted": lesson_id})


# ---- 内容项 ----
@router.get("/lessons/{lesson_id}/items")
async def list_items(
    lesson_id: str,
    type: str | None = None,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    return await TextbookService(db).list_items(lesson_id, type, viewer_id=_viewer_id(user))


@router.post("/lessons/{lesson_id}/items", status_code=201)
async def create_item(
    lesson_id: str,
    data: ItemIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    return await TextbookService(db).create_item(lesson_id, data)


@router.patch("/items/{item_id}")
async def patch_item(
    item_id: str,
    data: ItemPatch,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    return await TextbookService(db).patch_item(item_id, data)


@router.delete("/items/{item_id}", response_model=OkResponse)
async def delete_item(
    item_id: str,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await TextbookService(db).delete_item(item_id)
    return OkResponse(data={"deleted": item_id})


# ---- 导入 ----
@router.post("/import", response_model=OkResponse)
async def import_books(
    data: ImportIn,
    operator: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    if data.mode not in {"append", "replace"}:
        from app.core.errors import ValidationError
        raise ValidationError("mode 须为 append 或 replace")
    stats = await TextbookService(db).import_books(
        data.books, data.mode, data.name, operator.id
    )
    return OkResponse(data=stats)
