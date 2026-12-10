"""pytest 公共夹具：内存 SQLite 引擎与测试会话。"""
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.db.submissions import Submission, get_submissions_db
from app.main import app

TEST_DB_URL = "sqlite+aiosqlite:///:memory:"


@pytest_asyncio.fixture
async def engine():
    eng = create_async_engine(
        TEST_DB_URL,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield eng
    await eng.dispose()


@pytest_asyncio.fixture
async def submissions_engine():
    """独立暂存库也用内存库，测试与主库隔离，不落盘。"""
    eng = create_async_engine(TEST_DB_URL, connect_args={"check_same_thread": False}, poolclass=StaticPool)
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all, tables=[Submission.__table__])
    yield eng
    await eng.dispose()


@pytest_asyncio.fixture
async def db_session(engine):
    maker = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    async with maker() as session:
        yield session


@pytest_asyncio.fixture
async def client(engine, submissions_engine):
    maker = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    sub_maker = async_sessionmaker(submissions_engine, expire_on_commit=False, class_=AsyncSession)

    async def override_get_db():
        async with maker() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    async def override_get_submissions_db():
        async with sub_maker() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_submissions_db] = override_get_submissions_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        async def seed_admin(username: str, password: str = "pw1234") -> dict:
            """测试辅助：模拟系统预置/管理员后台创建的管理员，直接入库。

            公开注册接口已强制 role=user，测试不得再靠传 role=admin 钻越权漏洞。
            真实系统里 admin 由 require_admin 保护的 /users 接口创建（首个管理员由部署种子初始化）。
            返回该管理员的公开字段，供登录/TOTP 等流程使用。
            """
            from sqlalchemy import select
            from app.core.security import hash_password
            from app.models import User

            async with maker() as session:
                user = await session.scalar(select(User).where(User.username == username))
                if not user:
                    user = User(
                        username=username,
                        password_hash=hash_password(password),
                        name=username,
                        role="admin",
                        status="active",
                    )
                    session.add(user)
                    await session.commit()
                return {"id": user.id, "username": user.username, "role": user.role}

        async def make_admin_headers(username: str, password: str = "pw1234") -> dict:
            """返回预置管理员的 Bearer 令牌头（供只需 admin 身份的业务测试用）。"""
            from app.core.security import create_access_token
            info = await seed_admin(username, password)
            token = create_access_token(info["id"], "admin")
            return {"Authorization": f"Bearer {token}"}

        c.seed_admin = seed_admin
        c.make_admin_headers = make_admin_headers
        yield c
    app.dependency_overrides.clear()
