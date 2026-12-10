"""用户内容 API：上传（独立暂存库）、审核并入主库、分享发现、免费导入、举报联系方式。"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.deps import get_current_user, require_admin
from app.core.errors import ForbiddenError, NotFoundError, ValidationError
from app.db.session import get_db
from app.db.submissions import Submission, get_submissions_db
from app.models import User, UserBook, AgreementAcceptance, Textbook
from app.schemas.common import OkResponse
from app.services import TextbookService
from app.services.access_policy import access_policy
from app.services.visibility_policy import can_view_profile

router = APIRouter(prefix="/user-content", tags=["user-content"])

CURRENT_AGREEMENT_VERSION = "v1.0"
REPORT_EMAIL = "416449541@qq.com"
REPORT_QQ = "416449541"


class SubmissionIn(BaseModel):
    title: str = Field(min_length=1, max_length=128)
    payload: dict
    agreement_version: str | None = None
    visibility: str = "public"


class BookPatchIn(BaseModel):
    visibility: str | None = None
    price: int | None = None


@router.post("/submissions", status_code=201, response_model=OkResponse)
async def submit_book(
    data: SubmissionIn,
    user: User = Depends(get_current_user),
    sdb: AsyncSession = Depends(get_submissions_db),
):
    """用户上传：只进独立暂存库，状态 pending，不碰主库。"""
    if data.agreement_version != CURRENT_AGREEMENT_VERSION:
        raise ValidationError("请先同意用户协议 v1.0 后再上传")
    payload = data.payload or {}
    if not isinstance(payload.get("units"), list) or not payload["units"]:
        raise ValidationError("教材内容为空或格式不正确")
    if data.visibility not in ("public", "private"):
        raise ValidationError("可见范围仅支持 public 或 private")
    sub = Submission(
        owner_id=user.id, title=data.title, payload=payload,
        status="pending", visibility=data.visibility,
        agreement_version=data.agreement_version,
    )
    sdb.add(sub)
    await sdb.flush()
    return OkResponse(data={
        "id": sub.id, "status": sub.status, "visibility": sub.visibility,
        "agreement_version": data.agreement_version,
    })


@router.get("/submissions/mine", response_model=OkResponse)
async def my_submissions(
    user: User = Depends(get_current_user),
    sdb: AsyncSession = Depends(get_submissions_db),
):
    rows = (await sdb.execute(
        select(Submission).where(Submission.owner_id == user.id).order_by(Submission.created_at.desc())
    )).scalars().all()
    return OkResponse(data={"items": [
        {"id": s.id, "title": s.title, "status": s.status, "created_at": s.created_at.isoformat() if s.created_at else None}
        for s in rows
    ]})


async def _get_submission(sub_id: str, sdb: AsyncSession) -> Submission:
    sub = await sdb.get(Submission, sub_id)
    if not sub:
        raise NotFoundError("投稿不存在")
    return sub


@router.post("/submissions/{sub_id}/approve", response_model=OkResponse)
async def approve_submission(
    sub_id: str,
    admin: User = Depends(require_admin),
    sdb: AsyncSession = Depends(get_submissions_db),
    db: AsyncSession = Depends(get_db),
):
    """审核通过：payload 并入主库 textbooks，建已发布的 user_books 记录。"""
    sub = await _get_submission(sub_id, sdb)
    if sub.status != "pending":
        raise ValidationError("该投稿已审核，不能重复处理")
    payload = dict(sub.payload or {})
    # 用户在上传页填写的教材名称为准，避免暂存文件里的旧标题覆盖。
    payload["title"] = sub.title
    books_in_payload = payload.get("textbooks") or [payload]
    stats = await TextbookService(db).import_books(books_in_payload, "append", sub.title, sub.owner_id)
    textbook_ids = stats.get("book_ids") or []
    if not textbook_ids:
        raise ValidationError("教材内容为空，无法入库")
    visibility = sub.visibility if sub.visibility in ("public", "private") else "public"
    # 用户投稿不套用管理员的学员授权白名单：公有对所有学员可见（"*"），私有仅上传者可见。
    # 否则审核入库的教材 visible_users=[]，学员端教材库永远看不到。
    main_book = await db.get(Textbook, textbook_ids[0])
    if main_book is not None:
        main_book.visible_users = ["*"] if visibility == "public" else [sub.owner_id]
    ub = UserBook(
        owner_id=sub.owner_id, submission_id=sub.id, textbook_id=textbook_ids[0],
        payload=payload, title=sub.title, subtitle=payload.get("subtitle"),
        price=0, visibility=visibility, status="published",
    )
    db.add(ub)
    db.add(AgreementAcceptance(user_id=sub.owner_id, agreement_version=sub.agreement_version or CURRENT_AGREEMENT_VERSION))
    await db.flush()
    sub.status = "approved"
    from app.db.mixins import utcnow
    sub.reviewed_at = utcnow().isoformat()
    await sdb.flush()
    return OkResponse(data={"status": "approved", "user_book_id": ub.id, "stats": stats})


@router.post("/submissions/{sub_id}/reject", response_model=OkResponse)
async def reject_submission(
    sub_id: str,
    admin: User = Depends(require_admin),
    sdb: AsyncSession = Depends(get_submissions_db),
):
    sub = await _get_submission(sub_id, sdb)
    if sub.status != "pending":
        raise ValidationError("该投稿已审核，不能重复处理")
    sub.status = "rejected"
    from app.db.mixins import utcnow
    sub.reviewed_at = utcnow().isoformat()
    await sdb.flush()
    return OkResponse(data={"status": "rejected"})


@router.get("/submissions/pending", response_model=OkResponse)
async def pending_submissions(
    admin: User = Depends(require_admin),
    sdb: AsyncSession = Depends(get_submissions_db),
):
    rows = (await sdb.execute(
        select(Submission).where(Submission.status == "pending").order_by(Submission.created_at)
    )).scalars().all()
    return OkResponse(data={"items": [
        {"id": s.id, "title": s.title, "owner_id": s.owner_id, "created_at": s.created_at.isoformat() if s.created_at else None}
        for s in rows
    ]})


@router.get("/submissions/history", response_model=OkResponse)
async def submission_history(
    admin: User = Depends(require_admin),
    sdb: AsyncSession = Depends(get_submissions_db),
):
    """管理端投稿历史：保留全部状态（pending/approved/rejected），按提交时间倒序。"""
    rows = (await sdb.execute(
        select(Submission).order_by(Submission.created_at.desc())
    )).scalars().all()
    return OkResponse(data={"items": [
        {
            "id": s.id, "title": s.title, "owner_id": s.owner_id,
            "status": s.status, "visibility": s.visibility,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "reviewed_at": s.reviewed_at,
        }
        for s in rows
    ]})


@router.get("/submissions/{sub_id}/payload", response_model=OkResponse)
async def submission_payload(
    sub_id: str,
    admin: User = Depends(require_admin),
    sdb: AsyncSession = Depends(get_submissions_db),
):
    """管理端下载投稿原文：返回 payload JSON 与建议文件名。"""
    sub = await _get_submission(sub_id, sdb)
    safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in (sub.title or "投稿"))
    return OkResponse(data={
        "id": sub.id, "title": sub.title, "status": sub.status,
        "payload": sub.payload, "filename": safe + ".json",
    })


@router.get("/shared", response_model=OkResponse)
async def shared_books(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """分享发现：公开且已发布的教材；私有教材不出现在他人列表。"""
    rows = (await db.execute(
        select(UserBook).where(UserBook.visibility == "public", UserBook.status == "published")
        .order_by(UserBook.created_at.desc())
    )).scalars().all()
    return OkResponse(data={"items": [_book_out(b) for b in rows]})


@router.get("/mine", response_model=OkResponse)
async def my_books(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(
        select(UserBook).where(UserBook.owner_id == user.id).order_by(UserBook.created_at.desc())
    )).scalars().all()
    return OkResponse(data={"items": [_book_out(b) for b in rows]})


def _book_out(b: UserBook) -> dict:
    return {
        "id": b.id, "title": b.title, "subtitle": b.subtitle,
        "owner_id": b.owner_id, "textbook_id": b.textbook_id,
        "price": b.price, "visibility": b.visibility, "status": b.status,
        "downloads": b.downloads,
    }


@router.patch("/books/{book_id}", response_model=OkResponse)
async def patch_book(
    book_id: str,
    data: BookPatchIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    b = await db.get(UserBook, book_id)
    if not b:
        raise NotFoundError("教材不存在")
    if b.owner_id != user.id:
        raise ForbiddenError("只能修改自己的教材")
    if data.visibility is not None:
        if data.visibility not in ("public", "private"):
            raise ValidationError("可见范围仅支持 public 或 private")
        b.visibility = data.visibility
    if data.price is not None:
        if data.price != 0:
            raise ValidationError("当前版本仅支持免费分享，价格须为 0")
        b.price = data.price
    await db.flush()
    return OkResponse(data=_book_out(b))


@router.post("/books/{book_id}/import", response_model=OkResponse)
async def import_shared_book(
    book_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """导入他人教材：统一走 AccessPolicy 检查点（本期免费放行）。"""
    b = await db.get(UserBook, book_id)
    if not b:
        raise NotFoundError("教材不存在")
    await access_policy.check(b, user.id, db)
    if not b.payload:
        raise ValidationError("该教材尚无可用内容，请联系作者重新发布")
    b.downloads += 1
    await db.flush()
    return OkResponse(data={
        "book_id": b.textbook_id, "title": b.title, "price": b.price,
        "payload": b.payload,
    })


@router.get("/report-contact", response_model=OkResponse)
async def report_contact():
    """举报联系方式，公开可访问，供权利人提交版权投诉。"""
    return OkResponse(data={"email": REPORT_EMAIL, "qq": REPORT_QQ})


@router.get("/profile/{user_id}", response_model=OkResponse)
async def user_profile(
    user_id: str,
    viewer: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """用户主页：按主页可见性判断是否可查看。"""
    owner = await db.get(User, user_id)
    if not owner:
        raise NotFoundError("用户不存在")
    if not can_view_profile(owner.id, viewer.id, owner.profile_visibility):
        raise ForbiddenError("该用户主页不可见")
    rows = (await db.execute(
        select(UserBook).where(UserBook.owner_id == owner.id, UserBook.status == "published")
        .order_by(UserBook.created_at.desc())
    )).scalars().all()
    return OkResponse(data={
        "user_id": owner.id, "name": owner.name,
        "visibility": owner.profile_visibility,
        "items": [_book_out(b) for b in rows],
    })
