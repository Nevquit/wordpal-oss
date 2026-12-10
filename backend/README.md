# WordPal 后端 API

FastAPI 后端为学习端、管理后台、宠物端与站外市场提供统一数据与事件接口。当前实现覆盖 M2（基础服务）与 M3（学习主流程服务端化），M4 的事件异步消费仍在规划中。

## 技术栈

| 领域 | 选型 |
|---|---|
| 语言 / 框架 | Python 3.11+ / FastAPI / Uvicorn |
| 数据库 | SQLite（默认，开启 WAL）；可通过 `DATABASE_URL` 切换兼容连接串 |
| ORM / 迁移 | SQLAlchemy 2.0 async / Alembic |
| 校验 / 配置 | Pydantic v2 / pydantic-settings |
| 鉴权 | JWT access + refresh，bcrypt 密码哈希；管理员强制 TOTP |
| 测试 | pytest / pytest-asyncio / httpx，使用内存 SQLite |

## 目录结构

```text
backend/
├── app/
│   ├── main.py                 FastAPI 入口，挂载 /api/v1
│   ├── core/                   配置、安全、依赖、错误处理
│   ├── db/                     会话、Base、Alembic 迁移
│   ├── models/                 用户、教材、学习、考试、宠物、事件等模型
│   ├── schemas/                Pydantic 请求/响应模型
│   ├── repositories/           数据访问层
│   ├── services/               业务逻辑层
│   ├── api/v1/                 路由：认证、用户、教材、学习、统计、市场等
│   ├── events/                 事件信封与 Outbox
│   └── workers/                事件消费占位
├── tests/unit/                 pytest 单测
├── alembic.ini / pyproject.toml / .env.example
├── Dockerfile / pytest.ini
└── README.md
```

## 本地运行

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env
# 修改 SECRET_KEY；生产环境必须使用随机强密钥
alembic upgrade head
uvicorn app.main:app --reload --port 8080
```

接口文档：`http://localhost:8080/docs`  
健康检查：`http://localhost:8080/api/v1/health`

本地开发默认使用 `./wordpal.db`，无需单独安装数据库服务。

## 环境变量

主要配置见 `backend/.env.example`：

| 变量 | 说明 |
|---|---|
| `API_PREFIX` | API 前缀，默认 `/api/v1` |
| `DATABASE_URL` | 数据库连接串，默认 SQLite |
| `SECRET_KEY` | JWT 签名密钥，上线前必须替换 |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | access token 有效期 |
| `REFRESH_TOKEN_EXPIRE_DAYS` | refresh token 有效期 |
| `CORS_ORIGINS` | 本地多端口白名单；同源部署走 `/api/v1` |
| `SMTP_*` | 邮件配置，也可在管理后台保存 |
| `EMAIL_CODE_TTL_MINUTES` | 邮箱验证码有效期 |
| `EMAIL_RESEND_COOLDOWN_SECONDS` | 验证码重发冷却 |

## API 分组

| 前缀 | 说明 |
|---|---|
| `/health` | 健康检查与数据库检查 |
| `/auth` | 注册、登录、刷新、登出 |
| `/me` | 当前用户信息 |
| `/users` | 账号、班级、审计（需教师/管理员角色） |
| `/textbooks` | 教材、单元、课程、内容导入与查询 |
| `/messages` | 站内消息与教材导入申请 |
| `/learning` | 练习会话、答题提交、进度查询 |
| `/errors` | 错题本 |
| `/review` | 复习队列与复习提交 |
| `/exams` | 组卷、草稿续考、判分、考试报告 |
| `/stats` | 学习统计与管理端流量看板 |
| `/track` | 匿名访问埋点上报 |
| `/market` | 公开站外资源读取与 admin 增删改 |
| `/migration` | localStorage 历史数据迁移 |
| `/admin/mail` | 管理员邮件配置 |
| `/user-content` | 用户发布内容与授权 |

## 鉴权约定

- `POST /api/v1/auth/login` 返回 `access_token` 与 `refresh_token`。
- 受保护接口请求头：`Authorization: Bearer <access_token>`。
- 角色：`student` 只读学习资源，`teacher` 增加教材管理，`admin` 增加用户与系统管理。
- 停用账号无法通过鉴权。
- 管理员账号强制绑定 TOTP；中间令牌仅能访问 `/auth/totp/*`。
- 公开接口：健康检查、注册/登录、匿名埋点上报、市场读取。

## 数据库迁移

```bash
alembic revision -m "describe change"
alembic upgrade head
```

应用启动时也会执行 `alembic upgrade head`，确保部署后表结构同步。迁移脚本位于 `app/db/migrations/versions/`。

## 测试

```bash
cd backend
python -m pytest
```

当前共 70 项测试，使用内存 SQLite，不需要外部数据库。覆盖模型建表、密码与 JWT、TOTP、注册登录、邮箱验证码、RBAC、教材导入、练习答题、错题复习、考试判分、统计、流量看板、站外资源、迁移等。

## 部署说明

单主机部署请使用仓库根目录的 `docker-compose.yml`。API 容器只监听容器网络，公网入口由 Nginx 提供。详见 [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md)。
