"""账号、班级、审计业务逻辑。"""
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.core.security import hash_password
from app.models import AuditLog, Class, User
from app.repositories import AuditRepo, ClassRepo, UserRepo
from app.schemas.user import ClassIn, UserCreateIn, UserPatchIn


class UserService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.users = UserRepo(db)
        self.classes = ClassRepo(db)
        self.audit = AuditRepo(db)

    async def _log(self, operator_id: str | None, target_id: str | None, action: str, detail: dict | None = None) -> None:
        await self.audit.add(
            AuditLog(operator_id=operator_id, target_id=target_id, action=action, detail=detail)
        )

    async def list_users(self, **filters) -> tuple[list[User], int]:
        return await self.users.list(**filters)

    async def create_user(self, data: UserCreateIn, operator_id: str | None = None) -> User:
        if await self.users.get_by_username(data.username):
            raise ConflictError("用户名已存在")
        user = await self.users.add(
            User(
                username=data.username,
                password_hash=hash_password(data.password),
                name=data.name,
                role=data.role,
                grade=data.grade,
                class_id=data.class_id,
                status="active",
            )
        )
        await self._log(operator_id, user.id, "user.create", {"username": user.username, "role": user.role})
        return user

    async def get_user(self, user_id: str) -> User:
        user = await self.users.get_by_id(user_id)
        if not user:
            raise NotFoundError("用户不存在")
        return user

    async def patch_user(self, user_id: str, data: UserPatchIn, operator_id: str | None = None) -> User:
        user = await self.get_user(user_id)
        patch = data.model_dump(exclude_unset=True)
        for key, value in patch.items():
            setattr(user, key, value)
        await self.db.flush()
        await self._log(operator_id, user_id, "user.patch", patch)
        return user

    async def reset_password(self, user_id: str, password: str, operator_id: str | None = None) -> User:
        user = await self.get_user(user_id)
        user.password_hash = hash_password(password)
        await self.db.flush()
        await self._log(operator_id, user_id, "user.reset_password")
        return user

    async def delete_user(self, user_id: str, operator_id: str | None = None) -> None:
        user = await self.get_user(user_id)
        await self.users.delete(user)
        await self._log(operator_id, user_id, "user.delete", {"username": user.username})

    async def list_classes(self) -> list[Class]:
        return await self.classes.list()

    async def create_class(self, data: ClassIn, operator_id: str | None = None) -> Class:
        item = await self.classes.add(Class(grade=data.grade, name=data.name))
        await self._log(operator_id, item.id, "class.create", {"grade": item.grade, "name": item.name})
        return item

    async def delete_class(self, class_id: str, operator_id: str | None = None) -> None:
        item = await self.classes.get_by_id(class_id)
        if not item:
            raise NotFoundError("班级不存在")
        await self.classes.delete(item)
        await self._log(operator_id, class_id, "class.delete", {"name": item.name})

    async def list_audit(self, limit: int = 100) -> list[AuditLog]:
        return await self.audit.list(limit)
