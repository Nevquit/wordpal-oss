"""访问策略：所有「导入他人教材」的统一检查点。

本期只有 FreeAccessPolicy：price 恒为 0，永远放行。
后续积分模块接入时，替换为 PointsAccessPolicy（查余额、扣积分、写流水），
调用方无需改动 —— 这是收费分享不影响现有架构的关键插槽。
"""
from app.core.errors import ForbiddenError
from app.models import UserBook


class AccessPolicy:
    """访问策略基类：定义后续模块要实现的接口。"""

    async def check(self, book: UserBook, user_id: str, db=None) -> None:
        raise NotImplementedError


class FreeAccessPolicy(AccessPolicy):
    """本期实现：免费分享，不做任何扣费。price 字段预留但恒为 0。"""

    async def check(self, book: UserBook, user_id: str, db=None) -> None:
        if book.status != "published":
            raise ForbiddenError("该教材未发布或已下架")
        if book.price and book.price > 0:
            # 本期 price 恒为 0；若数据异常出现非 0，拒绝导入，避免绕过未来的计费。
            raise ForbiddenError("该教材需要积分，当前版本不支持积分交易")
        if book.visibility == "private" and user_id != book.owner_id:
            raise ForbiddenError("该教材为私有，仅作者可导入")


access_policy = FreeAccessPolicy()
