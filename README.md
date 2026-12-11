# 词伴 WordPal

词伴 WordPal 是一套模块化的英语学习软件。它以教材内容为主线，串起学习、听音、默写、抄写、跟读、错题、复习、考试与学习报告，并通过独立宠物模块提供陪伴与激励。

当前仓库是可运行的 Web MVP：学习端、管理后台、宠物端均为独立静态应用；后端提供统一的账号、教材、学习、错题、复习、考试、统计与站内服务 API。项目采用前后端分离、静态资源版本化、服务本地优先的架构，便于本地开发与单主机部署。

> **开源说明**：本仓库仅包含代码与一份教材格式模板，不包含真实教案/教材数据。`templates/cet4-vocabulary-template.json` 是可直接导入的 CET4 词汇示例；其他教材请通过管理后台导入。依赖教材数据的测试会在数据缺失时自动跳过。

---

## 核心能力

- **完整学习闭环**：教材浏览、单词背诵、听音默写、抄写、跟读、错题、复习、考试、统计报告。
- **多主题视觉**：经典奶油底贴纸风与青玉清新风，主题令牌与业务代码解耦。
- **服务端同步**：登录、注册后拉取云端教材快照；本地学习进度与服务端双向合并，离线可用。
- **管理后台**：教材解析/预览/入库、用户与班级管理、邮件配置、流量看板、站外资源维护。
- **站外学习市场**：公开浏览第三方学习资源，点击前进行风险确认。
- **流量埋点**：匿名访问、登录、注册事件上报，admin 流量看板展示 PV/UV/登录/新用户与趋势。
- **宠物陪伴**：学习事件通过跨端口消息驱动宠物状态，学习系统与宠物系统完全解耦。
- **测试体系**：前端 Node 单测与后端 pytest 并行覆盖，改动须先通过测试再提交。

---

## 端与端口

| 端 | 目录 | 本地端口 | 职责 |
|---|---|---:|---|
| 学生学习端 | `./` | 8000 | 教材、默写、复习、考试、统计、主题、站外市场入口 |
| 统一管理后台 | `admin/` | 8001 | 登录门、教材管理、用户管理、邮件管理、流量看板、站外资源 |
| 宠物陪伴端 | `pet/` | 8002 | 宠物养成、积分、商店、衣柜、状态快照 |
| 用户管理台（旧） | `user-admin/` | 8003 | 历史基线，已并入 8001，不再作为独立入口启动 |
| 站外市场 | `market/` | 8000 | `/market/` 独立静态页，公开浏览外部资源 |
| 后端 API | `backend/` | 8080 | FastAPI 服务；容器内部端口不对外暴露 |

线上单主机部署时，唯一公网入口是 Nginx；`/api/` 反向代理到后端容器。

---

## 快速开始

### 1. 本地启动前端

```bash
# 学习端
python -m http.server 8000 --bind 127.0.0.1 --directory .

# 管理后台
python -m http.server 8001 --bind 127.0.0.1 --directory admin

# 宠物端
python -m http.server 8002 --bind 127.0.0.1 --directory pet
```

学习端打开 `http://localhost:8000/`；管理后台打开 `http://localhost:8001/`，首次需使用后端 admin 账号登录。

### 2. 本地启动后端

要求 Python 3.11+。

```bash
cd backend
pip install -e ".[dev]"
cp .env.example .env
# 修改 .env 中的 SECRET_KEY，生产环境必须替换为随机强密钥
alembic upgrade head
uvicorn app.main:app --reload --port 8080
```

接口文档：`http://localhost:8080/docs`  
健康检查：`http://localhost:8080/api/v1/health`

本地开发时，`admin/config.js` 将 API 指向 `http://localhost:8080/api/v1`；同源部署时自动改用 `/api/v1`。

更多细节见 [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md)。

---

## Docker Compose 部署

```bash
cp backend/.env.example backend/.env
# 设置 SECRET_KEY；邮件可在管理后台配置
PUBLIC_PORT=8000 docker compose up -d --build
```

访问：

- 学习端：`http://<host>:8000/`
- 管理后台：`http://<host>:8000/admin/`
- 站外市场：`http://<host>:8000/market/`
- 健康检查：`http://<host>:8000/api/v1/health`

SQLite 数据保存在命名卷 `wordpal-data` 中。`docker compose down` 不会删除数据，`docker compose down -v` 会删除卷，请谨慎使用。

完整说明见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。

---

## 测试

```bash
# 前端：逐个运行所有 Node 单测
for f in tests/*.test.js; do node "$f" || exit 1; done

# 后端：使用内存 SQLite，无需外部数据库
cd backend && python -m pytest
```

当前状态：前端 103 个测试文件全部通过，后端 pytest 全部通过。

详细命令与覆盖范围见 [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md)。

---

## 文档索引

| 文档 | 说明 |
|---|---|
| [docs/README.md](docs/README.md) | 文档导航与阅读顺序 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 系统架构、端口、数据流与鉴权设计 |
| [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md) | 本地开发、配置与测试命令 |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Docker Compose、Nginx、备份与运维 |
| [docs/TEXTBOOK_TEMPLATE.md](docs/TEXTBOOK_TEMPLATE.md) | 教材 JSON 格式与 CET4 模板说明 |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | 阶段性功能演进记录 |
| [docs/用户协议.md](docs/用户协议.md) | 面向用户的协议文本 |
| [PRD-V1.1.md](PRD-V1.1.md) | 产品需求文档（内容版本 V1.3） |
| [WORK-SCHEDULE.md](WORK-SCHEDULE.md) | 里程碑与排期 |
| [backend/README.md](backend/README.md) | 后端 API 说明 |

---

## 目录结构

```text
.
├── index.html / styles.css / css/ / js/   学习端入口与前端代码
├── admin/                                统一管理后台
├── pet/                                  宠物陪伴端
├── user-admin/                           旧用户管理台基线
├── market/                               站外学习市场独立页
├── chinese/ / history/                   独立内容栏目
├── backend/                              FastAPI 后端与 pytest
├── templates/                            教材格式模板
├── docs/                                 项目文档
├── tests/                                前端单元测试
├── nginx.conf / nginx-locations.conf     Nginx 配置片段
└── docker-compose.yml                    单主机部署编排
```

---

## 设计原则

- **功能解耦**：学习、宠物、埋点、市场各自独立，通过事件或接口协作。
- **本地优先**：服务端不可用时仍可使用本地账号与本地学习数据。
- **静态资源版本化**：所有静态资源使用 `?v=`，变更代码必须同步升级版本号，避免浏览器缓存旧文件。
- **测试先行**：每个功能配独立单测，提交前必须跑通相关测试。
- **数据不入库**：仓库只保留代码与模板，真实教材数据由使用者自行导入。

---

## License

本项目使用 **Apache License 2.0**，详见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。

Copyright (c) 2026 Nevquit and WordPal contributors.

Apache License 不授予使用 WordPal 名称、商标或产品名进行背书与宣传的权利。
