# 英语学习软件产品需求文档（整合版）

| 项目 | 内容 |
|---|---|
| 产品名称 | 词伴 WordPal |
| 版本 | V1.3 |
| 日期 | 2026-12-02 |
| 文档状态 | 当前实现基线 / 后续迭代依据（含待实现项） |
| 产品类型 | 多端英语学习软件（Web 优先） |
| 目标用户 | 中小学生 |
| 核心方向 | 教材学习、听说读写训练、错题管理、智能复习、模拟考试、宠物激励 |

> 阅读提示：本文保留立项时的设计目标与需求口径。当前实现状态以根目录 `README.md` 与 `docs/` 文档为准；部署默认使用 SQLite，PostgreSQL 为可选连接方案。文档导航见 [docs/README.md](docs/README.md)。

## 变更说明

V1.3 在最初 V1.0 的单一学习端基础上，完成五项结构性调整：

1. **教材导入独立成管理端**：从学生学习端剥离，使用独立页面、独立端口、独立存储。
2. **宠物系统拆为独立模块**：学习系统只发标准事件，宠物系统独立处理积分、养成与商店；学习端仅展示只读快照和陪伴挂件。
3. **数据模型升级为多教材**：从单本示例教材扩展为教材数组，支持导入教材追加与替换。
4. **用户管理系统独立成第四端**：新增独立用户管理台规划，统一账号、角色、班级与状态管理。
5. **后端工程结构定型**：沿用 FastAPI + PostgreSQL，定义分层目录、模块边界、数据库表与 API 分组，作为服务端化依据。

V1.2 补充：4.5 键盘音效扩展为多音色可选库，并区分正确/错误提示音；用户管理系统为规划项，尚未实现。
V1.3 补充：新增第九章「后端技术架构与项目结构」。后端 M2 基础服务与 M3 学习主流程服务端化已落地，宠物/积分服务端化留待 M4。

---

## 一、产品定位

构建一套以教材和课程为基础的英语学习闭环：

> 教材课程 → 学习 → 听力 → 默写 → 抄写 → 跟读 → 错题本 → 自动复习 → 模拟考试 → 学习报告 → 宠物激励

学生应能够：看懂、听懂、读出、拼对、默对单词/短语/句子；理解并朗读课文；通过复习和考试真正掌握所学内容；在学习过程中获得积分，养成自己的宠物伙伴。

### 设计原则

1. 操作简单，适合中小学生，避免复杂操作。
2. 中英文对应关系准确，语音自然清晰。
3. 输入训练反馈及时，错误自动记录。
4. 复习任务自动安排，考试结果反映真实掌握情况。
5. 手机、平板、电脑体验一致，采用响应式布局。
6. 模块解耦：学习、教材管理、宠物各自独立，通过明确契约通信。

---

## 二、端与部署形态

| 端 | 端口 | 目录 | 职责 | 数据 |
|---|---|---|---|---|
| 学生学习端 | 8000 | 根目录 | 学习、练习、复习、考试、统计、宠物摘要与挂件 | 学习数据 localStorage |
| 教材导入管理台 | 8001 | `admin/` | 模板下载、解析校验、预览、教材库管理、推送教材 | 管理端 localStorage |
| 宠物陪伴端 | 8002 | `pet/` | 宠物养成、积分钱包、商店、衣柜、状态快照广播 | 宠物端 localStorage |
| 用户管理台（规划） | 8003 | `user-admin/` | 学生/教师/管理员账号、角色、班级、状态、密码重置、操作审计 | 用户管理端 localStorage |
| 后端 API 服务 | 8080 | `backend/` | 统一鉴权、业务 API、事件 Outbox、数据持久化 | PostgreSQL |

四个前端均为静态 Web 页面，可独立部署和独立迭代；用户管理台已实现，后端 API 已完成 M2/M3。默认仍为离线优先：跨端口数据传递通过浏览器 `postMessage` 完成，接收方校验来源主机名一致；学习端设置页可手动连接后端 8080，拉取服务端教材与学习快照、迁移 localStorage 数据，并在后续写操作中镜像回写。

---

## 三、总体架构与解耦约定

### 3.1 架构关系

- **学习端**不认识宠物的数据结构，不计算积分，只调用 `PetBridge.emit()` 发出标准学习事件。
- **宠物端**不读取学习端的教材、进度或考试数据，只消费事件信封，按自己的规则表加分。
- **管理端**不写学习端数据库，只通过消息推送教材包；学习端校验通过后自行入库。
- **学习端**订阅宠物状态快照，仅用于渲染首页摘要卡片和练习/考试页陪伴挂件。
- **用户管理台**是账号权威来源（规划）：只维护 userId、角色、班级、状态与登录凭据，不读写学习进度、错题、考试或宠物数据；学习端与宠物端均只通过 userId 关联，接收账号状态变更事件。

### 3.2 通信契约

教材推送（管理端 → 学习端）：

```text
EL_IMPORT_TEXTBOOKS { type, books, mode: 'new'|'replace', from, nonce }
EL_LEARN_READY      { type }   // 学习端就绪后触发管理端重发，避免丢失
```

宠物事件（学习端 → 宠物端）：

```text
{
  id: 'evt_xxx',            // 事件唯一 ID，用于去重
  type: 'answer.submitted',
  userId: 'u_xxx',
  at: 'ISO 时间',
  source: 'learning',
  data: { correct: true, mode: 'dictation', itemId: 'w_xxx' }
}
```

宠物消息（双向）：

| 消息 | 方向 | 说明 |
|---|---|---|
| `pet.events` | 学习端 → 宠物端 | 批量补发队列中的学习事件 |
| `pet.acked` | 宠物端 → 学习端 | 回执已处理事件 ID，学习端清队列 |
| `pet.ready` | 宠物端 → 学习端 | 宠物端就绪，触发补发 |
| `pet.hello` | 学习端 → 宠物端 | 携带 userId / name 建立绑定 |
| `pet.state.snapshot` | 宠物端 → 学习端 | 宠物状态快照，驱动挂件和摘要卡片 |

账号事件（用户管理台 → 学习端 / 宠物端，规划）：`ACCOUNT_CREATED`、`ACCOUNT_STATUS_CHANGED`、`ACCOUNT_ROLE_CHANGED`、`ACCOUNT_PROFILE_UPDATED`、`ACCOUNT_PASSWORD_RESET`。只传 userId、角色与状态，不传密码；详见 6.3。

---

## 四、学生学习端功能需求

### 4.1 账户与设置

- 注册：用户名、密码；注册页新增猫/狗选择和宠物昵称，注册后发出 `account.created` 事件。
- 登录：发出 `user.login` 事件；当日首次打卡积分只发一次。
- 设置项：美式/英式口音、男声/女声、语速、打字音效开关、音效类型、音量。
- 支持重置学习进度。

### 4.2 教材、单元与课程

- 层级：教材 → 单元 → 课程 → 学习内容。
- 每课四类内容：单词（英文、中文、音标、例句）、短语（英文、中文、例句）、句子（英文、中文、重点词）、课文（标题、中英文分段）。
- 支持多本教材；首页展示整体进度，教材列表可进入任意教材。
- 教材内容管理页支持人工新增/编辑/删除单元、课程和内容，调整顺序。

### 4.3 英语人声朗读

- 范围：单词、短语、句子、课文逐句、课文全文。
- 控制：播放、暂停、继续、重复、单句循环、逐词播放、语速调节。
- 语音由浏览器/设备提供的英语语音合成能力实现；朗读效果依赖本机语音包。

### 4.4 核心学习模式

| 模式 | 说明 |
|---|---|
| 默写 | 听音写英文或看中文写英文；检查拼写、顺序、空格与标点；显示错误位置；可重输；错题自动回流 |
| 抄写 | 看英文照着输入；逐词或整句输入；检查字母、顺序、空格和标点 |
| 跟读 | 播放、录音、录音回放、暂停、重复、语速调节；AI 识别与发音评分为后续阶段 |
| 课文学习 | 中英对照 / 仅英文 / 仅中文；点击单词查释义；逐句播放、全文播放、单句循环、跟读音频 |

### 4.5 键盘打字音效

音效分为**按键音**和**结果提示音**两类，均可配置、可开关、可调音量。

**按键音（可多选音色）**

- 每次输入字母播放一次按键音，删除字符使用独立的删除音效。
- 单词/短语/句子输入完成时播放完成提示音。
- 音色库支持选择，首期建议包含：
  - 机械键盘（青轴段落感）
  - 普通电脑键盘（薄膜键盘）
  - 打字机（咔哒 + 回车铃）
  - 麻将牌（碰撞脆响）
  - 射击（短促发射音）
  - 后续可扩展：雨滴、木琴、太空、泡泡等主题包
- 用户可在设置页选择默认音色，练习页也可临时切换；不同练习模式可记忆不同偏好。

**结果提示音**

- 答题**正确**：播放通过音（上扬、明亮、短促），与宠物挂件鼓掌动画同步。
- 答题**错误**：播放告警音（低沉/双短音，明显区别于通过音），与宠物挂件鼓励动画同步。
- 单词完成、整轮练习完成、考试提交可配置独立提示音。
- 结果提示音音量建议略高于按键音，避免被按键声盖住；考试中可单独关闭结果音。

**实现约定**

- 优先用 Web Audio 合成，避免依赖外部音频文件；如采用音频素材需本地打包、离线可用。
- 音效设置只影响本机播放，不写入学习记录，也不影响积分计算。

> 当前已实现：机械键盘、普通键盘、打字机三种音色及基础正确/错误提示音。麻将声、射击声及独立告警/通过音配置为本期新增需求，待实现。

### 4.6 错题本

- 来源：单词/短语/句子默写、抄写、考试答题。
- 记录：原始题目、错误答案、正确答案、错误次数、最近错误时间、来源课程、掌握状态。
- 支持按类型/课程筛选、单独练习、标记已掌握；连续答对 3 次自动标记掌握，历史保留。

### 4.7 复习模式

- 每日复习：今日待复习单词/短语/句子、历史错题、即将到期任务。
- 间隔复习：第 1、2、4、7、15 天；答错缩短为次日复习，答对按等级推进。
- 复习方式：看中文写英文、听英文写英文、看英文抄写、听音跟读、中英文互译。
- 统计：今日复习数量、已完成、正确率、未掌握与已掌握内容。

### 4.8 考试模式

- 范围：指定课程、指定单元、整本教材、全部历史错题。
- 题型：听写、中译英、单词拼写、短语默写、句子默写、翻译、听力理解（以题型的实际配置为准）。
- 设置：题量、时长、及格线、是否允许重做、题型比例、随机组卷。
- 规则：考试期间隐藏答案和提示；倒计时；自动保存草稿；提交后统一评分。
- 报告：总分、正确率、用时、各题型得分、错题列表、薄弱知识点、课程掌握情况；错题自动回流。

### 4.9 学习统计

- 指标：学习课程/单词/短语/句子数量、课文完成数、每日学习时长、练习次数、正确率、错误次数、考试次数。
- 展示：每日记录、周/月报告、课程完成进度、单词掌握率、学习趋势图。

### 4.10 宠物摘要与陪伴挂件

- 首页只读摘要卡片：宠物头像、名字、种类、等级、心情、饱腹、积分，点击跳转宠物端。
- 练习页与考试页右下角陪伴挂件：答对鼓掌并显示鼓励语，答错歪头鼓励，闲置时安静陪伴。
- 挂件随宠物端换装/喂食后的快照实时更新；学习端不写宠物数据。

---

## 五、教材导入管理台功能需求

### 5.1 模板

- CSV 模板：适合 Excel / WPS 填写，含表头和示例行。必需列：教材名称、单元名称、课程名称、类型、英文。
- JSON 模板：精确按结构编辑，支持单本教材、教材数组或 `{ textbooks: [...] }`。
- 支持导出当前教材备份作为修改模板。

### 5.2 上传与解析

- 点击选择或拖拽上传，支持 `.csv / .json / .txt`，UTF-8 编码。
- 本地解析，不上传服务器；展示教材/单元/课程/内容数量统计、问题行提示、前 12 条内容预览。
- CSV 约定：教材/单元/课程名称留空沿用上一行；类型支持中文或英文别名；课文用相同标题 + 不同段落序号的多行表示；重点词用逗号或顿号分隔。

### 5.3 入库方式

| 方式 | 说明 |
|---|---|
| 推送到学习端 | 打开学习端窗口后跨端口发送教材包，支持「追加」或「替换」；替换需二次确认，学习记录保留 |
| 保存到管理端教材库 | 管理端自己的本地数据库，可再次推送、下载或删除 |
| 下载教材包 JSON | 用于人工传递或后续接后端导入 |

---

## 六、用户管理系统功能需求（规划）

用户管理系统是独立的第四端，解决多角色账号的统一管理，避免账号逻辑散落在学习端。学习端保留本地兼容账号，后续逐步迁移到用户管理台下发的账号快照。

### 6.1 角色与组织

- 角色：学生、教师、管理员。
- 组织维度：年级、班级、教材权限范围。
- 学生账号归属班级；教师可查看所管班级的学习概况；管理员拥有全部权限。
- 账号状态：正常、停用、待审核；停用账号无法登录学习端和宠物端。

### 6.2 账号管理

- 支持新增、编辑、删除账号；支持按用户名/姓名/角色/班级/状态筛选与搜索。
- 支持批量导入/导出账号（CSV），字段：用户名、姓名、角色、年级、班级、初始密码、状态。
- 支持重置密码、启用/停用、批量分配班级、调整角色。
- 密码不明文存储；管理端不向其他端传输密码，只传 userId、角色与状态。
- 操作审计：记录谁在何时对哪个账号做了什么变更，保留最近若干条。

### 6.3 与学习端/宠物端的协作

- 用户管理台为账号权威来源；学习端注册/登录按钮可跳转到用户管理台，或由管理台下发账号快照。
- 下发事件：`ACCOUNT_CREATED`、`ACCOUNT_STATUS_CHANGED`、`ACCOUNT_ROLE_CHANGED`、`ACCOUNT_PROFILE_UPDATED`、`ACCOUNT_PASSWORD_RESET`。
- 学习端与宠物端接收消息时校验来源主机名一致，只按 userId 更新本地可见的账号状态，不反向写用户管理台数据。
- 宠物端继续按 userId 关联宠物；账号停用不影响宠物数据保留，只影响登录。

### 6.4 权限边界

| 角色 | 可见范围 |
|---|---|
| 学生 | 自己的学习、错题、考试、积分与宠物 |
| 教师 | 所管班级学生的汇总学习数据；不可查看密码，不可修改积分 |
| 管理员 | 全量账号与班级管理；不可直接改写学习记录与积分账本 |

---

## 七、宠物系统功能需求

### 7.1 创建与生命周期

- 注册时选择猫/狗与昵称，触发 `account.created`，宠物端按 userId 创建宠物。
- 老账号首次进入宠物端补建默认小猫，兼容已有数据。
- 宠物属性：名字、种类、心情、饱腹、等级、穿戴、库存、创建时间。
- 心情每日衰减 8 点，饱腹每日衰减 12 点；喂食恢复心情/饱腹，玩耍每 30 秒可加 8 点心情。

### 7.2 积分规则（在宠物端配置，可调整）

| 事件 | 积分 |
|---|---|
| 答对一题 | +2 |
| 完成一轮练习 | +3 |
| 完成每日复习 | +3 |
| 考试及格 | +15 |
| 考试满分 | 额外 +10 |
| 当日首次登录 | +5 |
| 错题标记已掌握 | +3 |

### 7.3 商店与衣柜

- 衣服 5 款：红色小帽、蓝色蝴蝶结、阳光围巾、星星披风、金色王冠，价格 30–150 分。
- 食物 5 种：小鱼干、骨头饼干、暖牛奶、生日蛋糕、三文鱼大餐，价格 10–60 分。
- 购买扣积分并进库存；衣服可穿戴/脱下，食物可喂食；SVG 宠物真实反映穿戴。
- 等级 = 1 + 累计获得积分 / 60（向下取整）；积分流水保留最近 30 条，账本最多 200 条。

### 7.4 事件桥

- 学习端事件先写本地队列，宠物端打开后补发，靠事件 ID 去重，处理后回执清队列。
- 宠物端换装、喂食、玩耍、收到事件后主动广播状态快照。
- 接收消息统一校验来源主机名，防止伪造来源写入。

---

## 八、数据模型

### 8.1 学习端（`english_learner_state_v1`）

```text
State {
  textbooks: [ Textbook ],     // 多本教材
  users: [ User ],
  currentUserId: string
}
Textbook { id, title, subtitle, description, units: [Unit] }
Unit { id, title, lessons: [Lesson] }
Lesson { id, title, words, phrases, sentences, texts }
User {
  id, name, password, createdAt,
  settings,                    // 口音/性别/语速/音效
  progress: { "type:itemId": { level, dueAt, seen, correct, wrong, streak, mastered, lastAt } },
  errors: [ErrorItem],
  stats: { "YYYY-MM-DD": { seconds, practice, correct, wrong, reviews, exams } },
  exams: [ExamReport],
  draft: object|null
}
```

### 8.2 管理端（`el_admin_textbook_library`）

```text
Batch { id, name, savedAt, books: [Textbook] }
Target { learningUrl }        // el_admin_learning_target
```

### 8.3 宠物端（`pet_state_v1`）

```text
Pet {
  id, userId, name, kind: 'cat'|'dog',
  mood, hunger, equipped: { hat, scarf, outfit },
  inventory: [{ sku, count }], createdAt, lastDecayAt, lastPlayAt, owner
}
Wallet { userId, points, totalEarned, ledger: [{ id, amount, reason, eventId, at }] }
State { pets: [Pet], wallets: { userId: Wallet }, processed: [eventId], lastUser: userId }
```

### 8.4 用户管理端（规划，`user_admin_state_v1`）

```text
Account {
  id (= userId), username, name, role: 'student'|'teacher'|'admin',
  grade, className, status: 'active'|'disabled'|'pending',
  passwordHash, createdAt, lastLoginAt
}
Audit { id, operatorId, targetId, action, at, detail }
State { accounts: [Account], classes: [{ id, grade, name }], audits: [Audit] }
```

> 用户管理端只保存账号与组织信息；学习记录、错题、考试、积分、宠物状态仍留在各自端，通过 userId 关联。

---

## 九、后端技术架构与项目结构（M2/M3 已落地）

后端采用 **FastAPI + PostgreSQL**，已完成基础服务与学习主流程服务端化，并把学习事件写入 Outbox，供 M4 宠物/积分服务消费。

### 9.1 技术选型

| 领域 | 选型 |
|---|---|
| 语言/框架 | Python 3.11+ / FastAPI / Uvicorn |
| 数据库 | PostgreSQL 15+ |
| ORM / 迁移 | SQLAlchemy 2.0（async）+ asyncpg / Alembic |
| 校验与配置 | Pydantic v2 / pydantic-settings |
| 鉴权 | JWT（access + refresh）+ bcrypt / argon2 密码哈希 |
| 测试 | pytest / pytest-asyncio / httpx |
| 异步任务 | Outbox + Worker；可选 Redis 做队列与缓存 |
| 部署 | Docker + docker-compose + Nginx + HTTPS |

### 9.2 分层原则

1. **API 层**（`app/api`）：只处理路由、鉴权、参数校验、响应封装，不写业务逻辑。
2. **Service 层**（`app/services`）：业务规则唯一落点，不依赖 HTTP 框架。
3. **Repository 层**（`app/repositories`）：数据访问封装，Service 不直接写 SQL。
4. **Event 层**（`app/events`）：用 Outbox 模式可靠投递学习事件；事件 ID 做幂等键。
5. **Worker 层**（`app/workers`）：异步处理积分结算、每日衰减、事件重试与报表聚合。
6. **前端兼容**：学习端保留离线 `postMessage` 事件桥；服务端已把 `answer.submitted`、`session.completed`、`review.completed`、`exam.submitted`、`error.mastered` 写入 Outbox，M4 由 Worker 统一消费并结算积分。

### 9.3 目录结构

```text
backend/
├── app/
│   ├── main.py                  # FastAPI 入口、路由注册、异常处理
│   ├── core/
│   │   ├── config.py            # 环境变量与配置
│   │   ├── security.py          # JWT、密码哈希、权限校验
│   │   ├── deps.py              # 依赖注入（DB、当前用户、角色）
│   │   └── errors.py            # 统一异常与错误码
│   ├── db/
│   │   ├── base.py              # DeclarativeBase、命名约定
│   │   ├── session.py           # async session / 事务
│   │   └── migrations/          # Alembic 迁移脚本
│   ├── models/                  # SQLAlchemy 模型
│   │   ├── user.py  textbook.py  learning.py
│   │   ├── exam.py  pet.py  event.py  admin.py
│   ├── schemas/                 # Pydantic 请求/响应模型
│   │   ├── user.py  textbook.py  learning.py
│   │   ├── exam.py  pet.py  common.py
│   ├── repositories/            # 数据访问
│   │   ├── user_repo.py  textbook_repo.py
│   │   ├── learning_repo.py  exam_repo.py  pet_repo.py
│   ├── services/                # 业务逻辑
│   │   ├── auth_service.py  user_service.py
│   │   ├── textbook_service.py  learning_service.py
│   │   ├── review_service.py  exam_service.py
│   │   ├── stats_service.py  pet_service.py
│   │   ├── event_service.py  import_service.py
│   ├── api/v1/                  # REST 路由
│   │   ├── auth.py  users.py  textbooks.py
│   │   ├── learning.py  errors.py  review.py
│   │   ├── exams.py  stats.py  pets.py
│   │   ├── events.py  import_.py  health.py
│   ├── events/
│   │   ├── envelope.py          # 统一事件信封
│   │   ├── publisher.py         # Outbox 写入
│   │   ├── consumer.py          # 幂等消费
│   │   └── outbox.py
│   └── workers/
│       ├── event_worker.py      # 事件投递与重试
│       ├── points_worker.py     # 积分结算
│       └── decay_worker.py      # 心情/饱腹每日衰减
├── tests/
│   ├── unit/  integration/  conftest.py
├── alembic.ini
├── pyproject.toml               # 依赖与工具配置
├── .env.example
├── Dockerfile
├── docker-compose.yml           # api / worker / db / redis(可选) / nginx
└── README.md
```

### 9.4 API 分组

| 前缀 | 说明 | 主要端点 |
|---|---|---|
| `/api/v1/auth` | 注册、登录、刷新令牌、登出 | `POST /register`, `/login`, `/refresh`, `/logout` |
| `/api/v1/users` | 账号与班级管理（管理员/教师） | `GET/POST/PATCH/DELETE /`, `/batch`, `/{id}/reset-password` |
| `/api/v1/textbooks` | 教材、单元、课程、内容、导入 | `GET/POST/PATCH/DELETE /`, `/{id}/units`, `/import` |
| `/api/v1/learning` | 练习会话、答题提交、进度 | `POST /sessions`, `POST /answers`, `GET /progress` |
| `/api/v1/errors` | 错题列表、标记掌握、专项练习 | `GET /`, `PATCH /{id}/master`, `POST /practice` |
| `/api/v1/review` | 今日待复习、复习提交 | `GET /due`, `POST /submit` |
| `/api/v1/exams` | 组卷、草稿、交卷、报告 | `POST /start`, `GET/PUT /draft`, `POST /submit`, `GET /{id}/report` |
| `/api/v1/stats` | 日/周/月报告、掌握度、趋势 | `GET /daily`, `/weekly`, `/monthly`, `/mastery` |
| `/api/v1/pets` | 宠物、商店、衣柜、积分流水 | `GET /`, `POST /feed`, `/play`, `/equip`, `GET /shop`, `/ledger` |
| `/api/v1/events` | 事件上报、回执、Outbox 状态 | `POST /events`, `POST /ack`, `GET /outbox` |
| `/api/v1/health` | 健康检查 | `GET /health` |

### 9.5 数据库表设计

```text
-- 账号与组织
classes(id, grade, name)
users(id, username, password_hash, name, role, status, grade, class_id,
      created_at, last_login_at)
audit_logs(id, operator_id, target_id, action, detail JSONB, created_at)

-- 教材与内容
textbooks(id, title, subtitle, description, created_at, updated_at)
units(id, textbook_id, title, position)
lessons(id, unit_id, title, position)
texts(id, lesson_id, title, position)
content_items(id, lesson_id, text_id, type, en, zh, phonetic, example,
              keywords JSONB, paragraph_index, en_paragraph, zh_paragraph,
              position)
import_batches(id, name, books JSONB, created_by, created_at)

-- 学习与考试
student_progress(user_id, item_id, level, due_at, seen, correct, wrong,
                 streak, mastered, last_at)
error_items(id, user_id, item_id, wrong_answer, correct_answer, count,
            created_at, last_at, source_lesson, mastered)
study_logs(id, user_id, date, seconds, practice, correct, wrong, reviews, exams)
exam_reports(id, user_id, scope, score, pass_line, duration_seconds,
             correct, total, report JSONB, created_at)
exam_drafts(user_id, draft JSONB, updated_at)

-- 宠物与经济
pets(id, user_id, name, kind, mood, hunger, equipped JSONB,
     created_at, last_decay_at, last_play_at)
wallets(user_id, points, total_earned)
wallet_ledgers(id, user_id, amount, reason, event_id, created_at)
pet_inventory(user_id, sku, count)
shop_items(sku, category, name, price, part, mood_bonus, hunger_bonus, description)

-- 事件与幂等
processed_events(event_id PK, processed_at)
event_outbox(id, event_type, payload JSONB, target, status, attempts,
             created_at, sent_at)
```

### 9.6 关键机制

- **幂等**：`processed_events.event_id` 唯一索引；重复事件不重复加分。
- **可靠投递**：业务事务内同时写业务数据和 `event_outbox`；Worker 投递成功后标记，失败按退避重试。
- **权限**：JWT 携带 `userId` 与 `role`；RBAC 限制学生/教师/管理员可见范围。
- **数据归属**：学习记录、错题、考试、宠物均按 `userId` 隔离；教材全局共享，教师可管理教材。
- **审计**：账号变更写入 `audit_logs`；管理端不可直接改写积分流水。
- **迁移**：Alembic 版本化所有表结构变更，禁止手工改库。

### 9.7 部署形态

- `docker-compose.yml` 包含 `api`、`worker`、`db`、`redis`（可选）、`nginx`。
- 通过 `.env.example` 管理数据库连接、JWT 密钥、CORS 白名单（四个前端域名）。
- `/api/v1/health` 供容器健康检查；全站 HTTPS。

---

## 十、非功能要求

- 响应式：手机单手操作、平板充分利用空间、电脑支持键盘输入。
- 视觉：10 后风格——奶油底色、多巴胺配色、粗描边、大圆角、贴纸装饰、吉祥物。
- 兼容：现代浏览器；语音朗读和录音依赖浏览器能力。
- 安全：跨端口消息校验来源主机名；事件 ID 去重；只传 userId，不传账号密码。
- 存储：当前为各端浏览器本地存储，不支持跨设备同步；后续可替换为后端 API，业务层无需改动。

---

## 十一、验收标准

### 11.1 学习闭环（V1.0 延续）

1. 打开教材并进入指定课程。
2. 学习单词、短语、句子和课文。
3. 播放所有英文内容的自然语音。
4. 完成单词、短语、句子默写与抄写。
5. 输入过程中听到键盘音效。
6. 完成课文跟读和录音回放。
7. 答题结果自动保存，错题自动回流。
8. 按复习计划完成每日复习。
9. 参加模拟考试并查看考试报告。
10. 查看学习进度与统计。

### 11.2 管理端与宠物端（V1.1 新增）

11. 独立管理端可下载模板、上传解析、预览并推送教材到学习端。
12. 学习端不再出现导入入口，只接收校验通过的教材推送。
13. 注册时可选猫/狗并命名，宠物端自动生成宠物。
14. 学习答题产生积分，购物、喂食、换装后挂件同步更新。
15. 重复事件不重复加分；伪造来源消息被拦截。

### 11.3 V1.2 新增验收项

16. 设置页可切换按键音色，至少包含机械键盘、普通键盘、打字机、麻将声、射击声；删除音与输入音可区分。
17. 答题正确播放通过音、错误播放告警音，两者听感明显不同，且可与宠物挂件动画同步；音量可独立调节。
18. 用户管理台可创建学生/教师/管理员账号，分配班级、重置密码、启停账号，并记录操作审计。
19. 停用账号无法登录学习端与宠物端；用户管理台不写入学习记录、积分或宠物数据。

### 11.4 V1.3 新增验收项（后端建成后）

20. FastAPI 服务可启动，`/api/v1/health` 返回正常，Alembic 可完成建库与迁移。
21. JWT 鉴权与 RBAC 生效：学生只能访问自己的数据，教师可见所管班级，管理员可管理账号。
22. 学习事件通过 Outbox 可靠投递，重复 event_id 不重复加分；四个前端可把本地 Store 调用切换为 API 调用。

---

## 十二、实现状态

| 模块 | 状态 |
|---|---|
| 学习端全功能（教材、朗读、默写、抄写、跟读录音、课文、错题、复习、考试、统计） | 已实现 |
| 10 后卡通视觉与吉祥物 | 已实现 |
| 多教材数据模型 | 已实现 |
| 独立教材导入管理台（8001） | 已实现 |
| 独立宠物端（8002）与事件桥 | 已实现 |
| 学习端宠物摘要卡片与陪伴挂件 | 已实现 |
| 键盘音效引擎（机械/普通/打字机）与基础结果提示音 | 已实现 |
| 扩展音色库（麻将/射击/雨滴/木琴）、独立通过音/告警音开关与试听 | 已实现（M1） |
| 独立用户管理台（8003）、角色班级/CSV/启停/密码重置/审计 | 已实现（M1） |
| 用户管理台账号推送 → 学习端接收（保留进度与 userId） | 已实现（M1） |
| AI 发音识别与评分 | 后续阶段 |
| Excel / PDF / Word 导入与 AI 教材识别 | 后续阶段 |
| 后端 FastAPI + PostgreSQL 骨架、全量数据模型与 Alembic 迁移（M2） | 已实现（M2） |
| 后端鉴权（JWT/bcrypt/RBAC）、用户/班级/审计 API（M2） | 已实现（M2） |
| 后端教材/单元/课程/内容 CRUD、树形查询与导入 API（M2） | 已实现（M2） |
| Docker Compose / nginx / 环境变量与接口文档（M2） | 已实现（M2） |
| 练习会话/答题/进度 API（M3） | 已实现（M3） |
| 错题本/复习计划 API（M3） | 已实现（M3） |
| 组卷/草稿/服务端判卷/考试报告 API（M3） | 已实现（M3） |
| 统计总览/每日趋势/课程掌握度 API（M3） | 已实现（M3） |
| 学习端 API 客户端、服务端快照与本地数据迁移（M3） | 已实现（M3） |
| 宠物积分服务端化与 Outbox 幂等 | 后续阶段（M4） |
| 跨设备同步（宠物端/导入台/管理台接入后端 API） | 后续阶段（M4 起） |
| 独立 iOS / Android App | 后续阶段 |

---

## 十三、后续规划

1. **V1.2 近期**：扩展音色库（麻将声、射击声等）、独立正确/错误提示音配置；建设独立用户管理台（8003）。
2. **阶段三**：接入语音识别与发音评测，增加单词级评分、漏读/错读判断、流利度建议。
3. **内容导入**：Excel 批量导入、PDF/Word 解析、AI 教材内容识别。
4. **服务端化**：按第九章结构落地 FastAPI + PostgreSQL 服务，四端接入统一 API，账号体系统一，支持跨设备同步、积分防作弊。
5. **独立 App**：在 Web MVP 稳定后封装移动端 App。
6. **宠物扩展**：更多宠物品种、场景、成就系统与学习任务联动。

---

## 附录：文件结构

```text
/
├── index.html          学习端入口
├── styles.css          共享/学习端卡通样式
├── js/
│   ├── core.js         学习数据层
│   ├── audio.js        朗读与音效
│   ├── app.js          页面与交互
│   └── pet-bridge.js   学习端事件发射与快照接收
├── admin/              教材导入管理台（8001）
│   ├── index.html
│   ├── styles.css / extra.css
│   ├── importer.js     CSV/JSON 解析
│   └── app.js          页面、教材库、推送
├── pet/                宠物陪伴端（8002）
│   ├── index.html
│   ├── styles.css / extra.css
│   ├── rules.js        积分规则
│   ├── core.js         宠物/钱包/库存
│   ├── bridge.js       事件接收与快照广播
│   └── ui.js           主页/商店/衣柜/流水
├── user-admin/         用户管理台（8003，规划）
│   ├── index.html
│   ├── styles.css / extra.css
│   ├── core.js         账号/班级/审计
│   └── app.js          列表、筛选、批量导入、重置密码
└── backend/            统一后端 API（8080，M2/M3 已实现，详见第九章）
    ├── app/            api / services / repositories / models / schemas / events / workers
    ├── tests/          unit / integration
    ├── alembic.ini  pyproject.toml  .env.example
    └── Dockerfile  docker-compose.yml  README.md
```
