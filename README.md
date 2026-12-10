# 词伴 WordPal

面向中小学生的多端英语学习软件。以教材课程为基础，串起「学习 → 听力 → 默写 → 抄写 → 跟读 → 错题 → 复习 → 考试 → 报告」的完整闭环，并用独立宠物模块做正向激励。

当前为可运行的 Web MVP：各端静态页面独立端口，学习端登录时优先连接后端并主动拉取后台入库教材，服务端不可用时退回本地账号；后端已完成 M2/M3（账号、教材、学习/错题/复习/考试/统计 API），AI 能力仍为后续规划。

> 开源说明：本仓库只包含代码，不含教材/教案数据。`templates/cet4-vocabulary-template.json` 是可直接导入的教材格式模板（CET4 词汇示例）；其他教材请通过管理后台自行导入。依赖教材数据的测试会在数据缺失时自动跳过。

## 文档

- [PRD-V1.1.md](PRD-V1.1.md) — 产品需求文档（内容版本 V1.3），含三端定位、功能需求、事件契约、数据模型、后端架构、验收标准与实现状态。
- [WORK-SCHEDULE.md](WORK-SCHEDULE.md) — 工作排期（M1–M8，W1–W20），含人日、角色、依赖与关键路径。

## 端与端口

| 端 | 端口 | 目录 | 职责 | 状态 |
|---|---|---|---|---|
| 学生学习端 | 8000 | `./`（根目录） | 教材只读查看、三阶段默写（自动朗读/自动聚焦/虚拟键盘/换肤）、课文跟读、错题、复习、考试、统计 | 已实现 |
| 统一管理后台 | 8001 | `admin/` | 打开即后端 admin 登录门；登录后含「教材管理」（解析/预览/入库/看板/导出）与「用户管理」（账号/角色/班级/启停/CSV/审计）两个模块 | 已实现 |
| 宠物陪伴端 | 8002 | `pet/` | 宠物养成、积分钱包、商店、衣柜、状态快照广播 | 已实现 |
| 用户管理台（旧） | 8003 | `user-admin/` | 已并入 8001 统一管理后台，仅保留代码与测试基线，不再作为独立入口启动 | 已合并 |
| 后端服务 | 8080（容器内） | `backend/` | FastAPI + PostgreSQL/SQLite 统一账号与学习主流程 API | M2/M3 已实现 |

## 本地启动

各端用静态服务器独立启动，互不影响：

```bash
# 学生学习端
python -m http.server 8000 --bind 127.0.0.1 --directory .

# 统一管理后台（打开后先用 admin 账号登录，再切换教材管理/用户管理）
python -m http.server 8001 --bind 127.0.0.1 --directory admin

# 宠物陪伴端
python -m http.server 8002 --bind 127.0.0.1 --directory pet

# 说明：原 8003 用户管理台已并入 8001，不再单独启动。
```

统一管理后台依赖后端 8080；打开 8001 会显示登录页，用后端 `admin` 账号登录。API 地址不在登录页输入：本地开发由 `admin/config.js` 指向 `http://localhost:8080/api/v1`；同源部署自动改用 `/api/v1`（Nginx 反代，8080 不对外提供服务）。管理员强制开启 TOTP 二次验证（谷歌验证器）：首次用密码登录后显示可扫描的二维码和 Base32 密钥（离线生成，不传第三方），扫码或手动输入密钥后填 6 位动态码完成绑定，系统生成 5 个一次性恢复码（仅展示一次，需抄写保存）；之后每次登录在密码后还需动态码或恢复码。中间令牌 5 分钟有效且只能访问 `/auth/totp/*`，无法调用其他接口。学生端不受影响，仍用账号密码登录。TOTP 算法用标准库实现（RFC 6238，无新增依赖），二维码生成器内置于 `admin/qrcode.js`（MIT 许可，无网络依赖），数据库迁移脚本 `app/db/migrations/versions/c4d2e8f10a6b_add_admin_totp.py`。
登录态与写操作都走后端鉴权，普通用户会被拒绝，token 失效会自动退回登录页。用户管理中管理员账号仅可更新密码；普通用户只读（可查看用户 ID、年级等），仅可停用/启用，不可编辑、重置密码或删除。

## Docker Compose 部署

单宿主机编排（2核/1.9G 足够），**唯一公网入口是 Nginx**；API 容器不映射 8080，只走容器网络。

```bash
# 1. 准备配置（仓库放在服务器的 /opt/wordpal）
cd /opt/wordpal
cp backend/.env.example backend/.env
openssl rand -hex 32          # 把结果写入 backend/.env 的 SECRET_KEY
# 邮件可在管理后台「邮件管理」页配置；如服务器直连 SMTP 受限，
# 代理填 host.docker.internal:7897（宿主机代理需已启动）

# 2. 启动（备案前用非 80 端口；备案完成后把 PUBLIC_PORT 改成 80）
PUBLIC_PORT=8000 docker compose up -d --build

# 3. 访问
# 学习端  http://<服务器IP>:8000/
# 管理端  http://<服务器IP>:8000/admin/
# 用户端  http://<服务器IP>:8000/user/
# 健康检查 http://<服务器IP>:8000/api/v1/health
```

关键约定：

- SQLite 数据放在命名卷 `wordpal-data`（容器内 `/data/wordpal.db`），代码已开启 WAL + `busy_timeout`；`docker compose down` 不会删数据，`down -v` 会删，慎用。
- 镜像启动先跑 `alembic upgrade head`（幂等）再起 uvicorn；迁移版本在 `backend/app/db/migrations/versions/`。
- 静态页只读挂载进 Nginx：`/`、`/admin/`、`/user/`；`backend/` 源码与 `.env` 不进静态根目录。
- 首次登录需用管理后台创建 admin 账号（注册接口可创建 admin，生产环境请立即改密并开启 TOTP）。
- 常用运维：`docker compose logs -f api`、`docker compose restart`、`docker compose ps`。

## 音频清单工作流

音频采用离线清单 + 人工审核，不在学习端运行时请求第三方 API：

```bash
# 1. 从教材数据生成词条清单和 js/audio-manifest.js
node tools/audio/build-manifest.js

# 2. 可选：拉取候选音标/音频地址（默认全量，可加数字限制条数）
node tools/audio/fetch-candidates.js 20

# 3. 人工复核 data/音频候选_字典API.json：只把确认可用的候选设为 approved:true

# 4. 下载已审核音频到 data/audio/（未审核项不会下载）
node tools/audio/download-approved.js

# 5. 重新生成清单，verified 词条会在学习端优先播放本地音频
node tools/audio/build-manifest.js
```

## 单元测试

每个功能都配有独立单测，改动后须跑通再提交：

```bash
node tests/audio.test.js          # 音效扩展与本地音频优先播放（25 项）
node tests/audio-manifest.test.js # 音频清单工具（23 项）
node tests/console-auth.test.js   # 统一后台鉴权+用户API数据层（32 项）
node tests/console-app.test.js    # 统一后台登录门+双模块集成+用户权限（32 项）
node tests/console-totp.test.js   # 管理员两步登录/二维码与密钥展示/恢复码一次性（21 项）
node tests/qrcode.test.js         # 离线二维码生成：静默区/定位图案/确定性/SVG 渲染（13 项）
node tests/boot-screen.test.js    # 宠物主题加载页：首页嵌入/提示轮播/淡出移除（15 项）
node tests/dashboard.test.js      # 教材数据看板聚合/渲染/导出（35 项）
node tests/dictation.test.js      # 三阶段默写/自动朗读/虚拟键盘/光标按空格跳格/上一题/停留时长可配置/删除键回焦/回车清空重输不跳题/答错后逐字删保留红框与重新提交（151 项）
node tests/review-dictation.test.js # 复习手写与默写风格对齐：书写线/虚拟键盘/逐字绿红标色/改错重交/选择题保持原样（15 项）
node tests/forgot-password.test.js # 忘记密码：ApiClient 四接口、登录页入口、重置表单校验（21 项）
node tests/user-admin.test.js     # 旧用户管理台数据层基线（36 项）
node tests/account-bridge.test.js # 账号打通端到端（22 项）
node tests/api-client.test.js     # 学习端 API 客户端/迁移/登录即上传本地学习状态（20 项）
node tests/server-pull.test.js    # 服务端教材拉取/品牌登录门/进度口径统一/设置保存返回/上传入口/注册表单校验（40 项）
node tests/admin-api.test.js      # 导入台后端 API（19 项）
node tests/textbook-data.test.js  # 教材数据一致性、导入台解析、Developing ideas 与课文2、课文重要短语与中文回填校验（31 项）
python tests/db-phrases.test.py   # 数据库短语/句子中文与新增短语校验（5 项）

# 后端（无需 PostgreSQL，测试用内存 SQLite）
cd backend && python -m pytest    # 76 项：模型/鉴权（含 TOTP 算法与两步登录、邮箱验证码/找回密码）/SQLite WAL 并发/用户/教材/学习/复习/考试/统计/迁移
```

主数据已合并 `data/英语七上_外研版2024_课文重要短语.json` 的 123 条课文重要短语，并为短语与句子补齐中文：中文默写可以正常显示中文提示。修改教材数据后可依次运行 `node scripts/merge-phrases.js`、`node tools/audio/build-manifest.js`、`python scripts/sync-db-phrases.py` 同步元数据与数据库（增量入库，保留学习进度）。默写页新增「上一题」；答对后正确答案的停留时长可在设置页调节（0.6s~5s，默认 1.8s）；多词默写时光标只在学习者按空格后前进到下一格，不会因拼对第一个词自动跳格。

学习状态会持久化到服务端数据库：用服务端账号登录时，先上传本地已有的进度/错题/统计/考试（幂等 upsert，不覆盖已有记录），再拉取服务端快照；学习过程中的答题、考试、学习时长也会自动回写。设置页「学习数据」提供「上传到服务端数据库」与「全部迁移」手动入口；未登录服务端时数据仅存浏览器本地。注册流程已加固：用户名须 2–32 位字母/数字/下划线，密码至少 6 位，注册时需填确认密码；前端与本地 Store、后端公开注册接口规则一致，非法用户名/弱密码会被拒绝。默写答错后可用虚拟删除键或物理退格逐字删末字符，错误红框保留并实时更新红色标记；改动后按钮变「重新提交」（回车亦可重新提交），未改动时按回车仍是清空重输并留在当前题；「清空重输」按钮仍一次性清空。忘记密码与邮箱绑定：设置页可绑定邮箱（发码→确认），登录页「忘记密码？」输入邮箱收 6 位验证码后设新密码；后端新增 `email_codes` 表（验证码加盐哈希、5 分钟有效、一次性、60 秒重发限制），未绑定邮箱不泄露、重复邮箱拒绝。邮件走标准库 SMTP，需配置 `SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD`（或在管理后台邮件管理页面保存）后真实发信；验证码只通过邮件送达，接口不回显。复习手写输入（看中文写英文/听音/抄写）已与默写完全对齐：一词一线书写线、虚拟键盘、逐字绿红标色、提交后可改错重交（选择题模式保持原样）。静态资源版本号持续升级以避免浏览器缓存旧代码。首屏新增宠物主题加载页：资源下载期间展示贴纸风宠物动画和轮播提示语（`js/boot-screen.js`，预告后续宠物系统），`window.load` 后最短展示 900ms 再淡出，8 秒兜底自动关闭，不阻塞登录门。SQLite 连接统一开启 WAL、`busy_timeout=5000ms`、`synchronous=NORMAL`，避免多人同时答题时出现 `database is locked`；复习到期日改用 UTC 日期，修复本地凌晨错排一天的问题。

学习端每次打开都显示「词伴.WordPal」注册/登录页，本地虽有旧账号也不会自动登录，必须显式登录（退出后同样回到登录页）。登录优先使用后端账号：注册时可选猫/狗并命名，登录后自动拉取 8001 后台入库的教材；后端未启动时可注册本地账号。教材只读页也可点「从服务端拉取教材」用后台账号登录并刷新。跟读页支持 `[` / `]`（或页面按钮）调节语速，朗读时逐词高亮。教材总进度、单元课程进度与课程页进度统一按「已学」统计，掌握度单独展示；设置页保存或点击返回后会回到进入设置前的页面。七个单元中六个正课每课有两篇课文：课文1 为 Understanding ideas（原提取内容），课文2 为 Developing ideas（`data/课文_Developing_ideas_六篇.json`，共 35 段）；课程页课文 tab 与课文跟读均已包含两篇。

## 目录结构

```
.
├── PRD-V1.1.md          产品需求文档（V1.3）
├── WORK-SCHEDULE.md     工作排期
├── index.html           学习端入口
├── styles.css           10 后卡通风格基础样式
├── js/                  学习端脚本
│   ├── core.js          学习端状态与业务逻辑（含服务端快照写回）
│   ├── api-client.js    服务端 API 客户端/快照同步/本地迁移
│   ├── audio.js         朗读与音效引擎
│   ├── pet-bridge.js    学习事件发射 / 宠物快照接收
│   └── app.js           页面渲染与交互
├── admin/               统一管理后台（8001）：auth.js 鉴权 / user-core.js 用户API / users-view.js 用户视图 / app.js 主控
├── pet/                 宠物陪伴端（8002）
├── user-admin/          旧用户管理台（已并入 admin/，仅留基线）
├── backend/             后端 API（8080，M2/M3）
│   ├── app/             分层代码（core/db/models/schemas/repos/services/api/events/workers）
│   ├── tests/           pytest 单测
│   └── Dockerfile / docker-compose.yml / alembic.ini
└── tests/               前端单元测试
    ├── audio.test.js
    ├── user-admin.test.js
    ├── account-bridge.test.js
    └── api-client.test.js
```

## 设计要点

- **解耦**：学习系统只发标准学习事件，宠物系统独立消费事件、维护积分与养成；学习端不读写宠物数据，只订阅状态快照渲染摘要卡片与陪伴挂件。
- **跨端口通信**：`postMessage` + 同源主机名校验 + 事件 ID 去重；事件先入本地队列，目标端就绪后补发并 ACK。
- **视觉**：奶油底色、多巴胺配色、粗描边大圆角、3D 按压按钮、SVG 吉祥物，面向 10 后审美。
