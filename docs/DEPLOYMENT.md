# 部署与运维

## 部署模型

项目使用根目录 `docker-compose.yml` 做单主机部署，包含两个服务：

- `api`：FastAPI 后端，只监听容器网络，不映射宿主机端口。
- `nginx`：唯一公网入口，负责静态站点与 `/api/` 反向代理。

静态目录通过只读卷挂载到 Nginx：`web`、`admin`、`user-admin`、`chinese`、`history`、`market`。

## 首次部署

```bash
# 仓库放到服务器，例如 /opt/wordpal
cd /opt/wordpal

cp backend/.env.example backend/.env
# 必须修改 SECRET_KEY 为随机强密钥（>=32 字节）
# 邮件可在管理后台「邮件管理」页配置

PUBLIC_PORT=8000 docker compose up -d --build
```

备案完成后将 `PUBLIC_PORT` 改为 80。HTTPS 证书通过 `/etc/letsencrypt` 只读挂载，Nginx 配置见 `nginx.conf`。

## 访问入口

| 路径 | 说明 |
|---|---|
| `/` | 学习端 |
| `/admin/` | 管理后台 |
| `/user/` | 旧用户管理台基线 |
| `/market/` | 站外学习市场 |
| `/chinese/` | 语文栏目 |
| `/history/` | 历史栏目 |
| `/api/v1/health` | 健康检查 |

`/market/`、`/admin/`、`/user/`、`/chinese/`、`/history/` 都必须有独立 Nginx `location`；否则会被主站 SPA 兜底，打开错误页面。

## 数据与备份

SQLite 数据库位于命名卷 `wordpal-data`，容器内路径 `/data/wordpal.db`。

```bash
# 查看容器
docker compose ps

# 备份（在宿主机执行，路径按实际卷位置调整）
sudo cp /var/lib/docker/volumes/wordpal_wordpal-data/_data/wordpal.db \
        ./backups/wordpal-$(date +%Y%m%d).db

# 恢复前先停止 api
docker compose stop api
# 覆盖数据库文件后再启动
docker compose start api
```

注意：

- `docker compose down` 不会删除数据卷。
- `docker compose down -v` 会删除卷和全部数据，禁止在生产环境随意执行。
- 应用启动时会执行 `alembic upgrade head`，迁移是幂等的。

## 常用运维

```bash
docker compose logs -f api
docker compose logs -f nginx
docker compose restart nginx
docker compose up -d --build api
docker compose up -d --force-recreate nginx
```

## 管理员

首次使用需创建 admin 账号。管理员强制开启 TOTP 两步验证：密码登录后绑定验证器并保存一次性恢复码。普通用户不能访问用户管理或任何 admin 写接口。

## 缓存与发布

静态资源使用 `?v=` 版本号和 immutable 缓存。发布新前端代码时必须同步升级 HTML 中的版本号，否则用户浏览器可能继续加载旧文件。历史多次问题都源于版本号未升级。

发布步骤建议：

1. 修改代码与对应 HTML 版本号。
2. 跑通前端与后端测试。
3. 提交并推送。
4. 服务器拉取代码。
5. 重建或重启所需容器。
6. 逐项验证入口页面与 API。

## 安全提醒

- `.env` 不入库，生产密钥单独保管。
- 管理后台邮箱配置优先于 `.env` 中的 SMTP 配置。
- 站外链接仅作为入口，页面必须保留第三方风险提示。
- 仓库开源版本不含真实教材与用户数据。
