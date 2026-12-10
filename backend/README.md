# 词伴 WordPal · 后端 API

FastAPI + PostgreSQL 后端服务，为四个前端端（学习端 8000、导入台 8001、宠物端 8002、用户管理台 8003）提供统一数据与事件接口。当前完成 **M2：后端基础服务 + M3：学习主流程服务端化**。

## 技术栈

| 领域 | 选型 |
|---|---|
| 语言/框架 | Python 3.11+ / FastAPI / Uvicorn |
| 数据库 | PostgreSQL 15（测试用 SQLite 内存库） |
| ORM/迁移 | SQLAlchemy 2.0 async + asyncpg / Alembic |
| 校验/配置 | Pydantic v2 / pydantic-settings |
| 鉴权 | JWT（access + refresh）+ bcrypt（SHA256 预哈希） |
| 测试 | pytest / pytest-asyncio / httpx |

## 目录结构

```text
backend/
├── app/
│   ├── main.py                FastAPI 入口
│   ├── core/                  config / security / deps / errors
│   ├── db/                    base / session / migrations
│   ├── models/                user / textbook / learning / exam / pet / event
│   ├── schemas/               Pydantic 请求/响应
│   ├── repositories/          数据访问
│   ├── services/              业务逻辑
│   ├── api/v1/                auth / users / textbooks / learning / errors / review / exams / stats / migration / health
│   ├── events/                统一事件信封与 Outbox 写入
│   └── workers/               事件 Worker（当前占位，M4 消费 Outbox）
├── tests/unit/                pytest 单测
├── alembic.ini / pyproject.toml / .env.example
├── Dockerfile / docker-compose.yml / nginx.conf
└── pytest.ini
```

## 本地运行

```bash
# 1. 安装依赖
pip install -e ".[dev]"

# 2. 复制环境变量并按需修改（尤其 SECRET_KEY）
cp .env.example .env

# 3. 启动 PostgreSQL（或直接用 docker-compose）
docker compose up -d db

# 4. 执行迁移
alembic upgrade head

# 5. 启动服务
uvicorn app.main:app --reload --port 8080
```

打开 http://localhost:8080/docs 查看 OpenAPI 文档。

## Docker 一键部署

```bash
cd backend
cp .env.example .env   # 修改密钥与数据库密码
docker compose up -d --build
```

包含 `db`（PostgreSQL）、`api`（8080）、`worker`（占位）、`redis`、`nginx`。`api` 启动前自动执行 `alembic upgrade head`。生产环境请在 nginx.conf 配置 HTTPS 证书。

## 测试

```bash
cd backend
python -m pytest
```

测试使用内存 SQLite，**不需要 PostgreSQL**，共 36 项。覆盖：健康检查、模型建表、密码/JWT、注册登录刷新、RBAC、账号/班级/审计、教材 CRUD/导入、练习会话/答题/进度、错题/复习、考试组卷/判卷/报告、统计趋势、本地数据迁移、Alembic 升降级。

## 已实现 API（M2/M3）

| 前缀 | 端点 |
|---|---|
| `/api/v1/health` | `GET /health`、`GET /health/db` |
| `/api/v1/auth` | `POST /register`、`/login`、`/refresh`、`/logout`；`GET /me` |
| `/api/v1/users` | 账号 CRUD、班级、审计（需教师/管理员角色） |
| `/api/v1/textbooks` | 教材/单元/课程/内容 CRUD、树形查询、`POST /import` |
| `/api/v1/learning` | 练习会话、答题提交、进度查询 |
| `/api/v1/errors`、`/api/v1/review` | 错题本、复习队列、复习提交与完成 |
| `/api/v1/exams` | 组卷、草稿续考、交卷判分、考试报告 |
| `/api/v1/stats` | 总览、每日趋势、课程掌握度 |
| `/api/v1/migration` | `POST /local`：localStorage 历史数据迁移（幂等） |

宠物/钱包/商店与 Outbox 消费（pets / events）在 M4 实现。

## 鉴权约定

- `POST /auth/login` 返回 `access_token` 与 `refresh_token`。
- 受保护接口在请求头带 `Authorization: Bearer <access_token>`。
- 角色：`student`（只读教材/学习接口）、`teacher`（+教材管理）、`admin`（+用户管理）。
- 停用账号无法通过鉴权。
