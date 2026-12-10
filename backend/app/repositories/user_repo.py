"""账号与班级的数据访问。"""
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuditLog, Class, User


class UserRepo:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, user_id: str) -> User | None:
        return await self.db.get(User, user_id)

    async def get_by_username(self, username: str) -> User | None:
        result = await self.db.execute(select(User).where(User.username == username))
        return result.scalars().first()

    async def list(
        self,
        role: str | None = None,
        status: str | None = None,
        class_id: str | None = None,
        keyword: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[User], int]:
        stmt = select(User)
        count_stmt = select(func.count()).select_from(User)
        if role:
            stmt = stmt.where(User.role == role)
            count_stmt = count_stmt.where(User.role == role)
        if status:
            stmt = stmt.where(User.status == status)
            count_stmt = count_stmt.where(User.status == status)
        if class_id:
            stmt = stmt.where(User.class_id == class_id)
            count_stmt = count_stmt.where(User.class_id == class_id)
        if keyword:
            pattern = f"%{keyword}%"
            cond = User.username.ilike(pattern) | User.name.ilike(pattern)
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)
        total = (await self.db.execute(count_stmt)).scalar_one()
        result = await self.db.execute(stmt.order_by(User.created_at.desc()).offset(offset).limit(limit))
        return list(result.scalars().all()), total

    async def add(self, user: User) -> User:
        self.db.add(user)
        await self.db.flush()
        return user

    async def delete(self, user: User) -> None:
        await self.db.delete(user)
        await self.db.flush()


class ClassRepo:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, class_id: str) -> Class | None:
        return await self.db.get(Class, class_id)

    async def list(self) -> list[Class]:
        result = await self.db.execute(select(Class).order_by(Class.grade, Class.name))
        return list(result.scalars().all())

    async def add(self, item: Class) -> Class:
        self.db.add(item)
        await self.db.flush()
        return item

    async def delete(self, item: Class) -> None:
        await self.db.delete(item)
        await self.db.flush()


class AuditRepo:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def add(self, log: AuditLog) -> AuditLog:
        self.db.add(log)
        await self.db.flush()
        return log

    async def list(self, limit: int = 100) -> list[AuditLog]:
        result = await self.db.execute(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit))
        return list(result.scalars().all())
