# 本地开发

## 环境要求

- Python 3.11+
- Node.js（仅用于运行前端单测）
- 可选：Docker / Docker Compose（用于单主机部署或容器化调试）

仓库没有前端构建步骤，静态文件可直接由任意静态服务器提供。

## 启动各端

在项目根目录分别执行：

```bash
python -m http.server 8000 --bind 127.0.0.1 --directory .
python -m http.server 8001 --bind 127.0.0.1 --directory admin
python -m http.server 8002 --bind 127.0.0.1 --directory pet
```

地址：

- 学习端：`http://localhost:8000/`
- 管理后台：`http://localhost:8001/`
- 宠物端：`http://localhost:8002/`
- 站外市场：`http://localhost:8000/market/`

`user-admin/` 为历史基线，已并入 8001，不再单独启动。

## 启动后端

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env
# 修改 .env：至少替换 SECRET_KEY
alembic upgrade head
uvicorn app.main:app --reload --port 8080
```

接口文档：`http://localhost:8080/docs`  
健康检查：`http://localhost:8080/api/v1/health`

本地开发默认使用 SQLite 文件 `./wordpal.db`，无需安装 PostgreSQL。

## 前端 API 配置

- 学习端：通过 `js/api-client.js` 判断主机名，本地走 `http://localhost:8080/api/v1`，同源部署走 `/api/v1`。
- 管理端：`admin/config.js` 本地指向 `http://localhost:8080/api/v1`。
- 市场页：`market/index.html` 中的 `API_BASE` 与学习端一致。

如需自定义后端地址，学习端可在 localStorage 设置 `wordpal_api_config_v1`。

## 测试

### 前端

```bash
cd <repo-root>
for f in tests/*.test.js; do node "$f" || exit 1; done
```

测试均为独立 Node 脚本，不需要浏览器。依赖教材数据的测试在开源仓库中会自动跳过。

常用单项测试：

```bash
node tests/cet4-template.test.js       # CET4 教材模板可导入性
node tests/dashboard.test.js           # 教材看板聚合
node tests/dictation.test.js           # 默写主流程
node tests/console-auth.test.js        # 后台鉴权与用户接口
node tests/traffic-tracker.test.js     # 访问埋点
```

### 后端

```bash
cd backend
python -m pytest
```

测试使用内存 SQLite，不需要外部数据库。覆盖模型、鉴权、注册登录、教材、学习、错题、复习、考试、统计与迁移。

## 代码变更约定

- **一个功能一次提交**：提交信息说明功能或修复点。
- **测试前置**：改动后先跑相关单测，再跑全量测试。
- **静态资源版本号**：修改 `css/`、`js/`、`admin/`、`market/` 中的静态文件后，必须升级对应 HTML 的 `?v=` 参数。
- **数据不入库**：不要提交教材 JSON、用户数据、数据库文件或本地密钥。

## 推荐开发流程

1. 从 `docs/ARCHITECTURE.md` 确认改动涉及的边界。
2. 在对应模块修改代码。
3. 新增或更新单测。
4. 升级静态资源版本号。
5. 运行全量前端与后端测试。
6. 单独提交该功能。
