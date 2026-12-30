# Oura Insights Dashboard 部署指南

[English](DEPLOY.md) · **简体中文** · [返回中文说明](README.zh-CN.md)

仓库包含前端界面、API 路由、OAuth 授权与数据同步逻辑、依赖版本锁定文件和数据库表结构。健康记录保存在 PostgreSQL 中。请使用私密的密钥管理工具保存密钥。

## 使用现有数据库恢复部署

1. 克隆仓库的 `main` 分支。使用 Node.js 24 和 npm。部署平台需要支持长期运行的 Node.js 进程，并允许应用通过 TCP 连接 PostgreSQL、通过 HTTPS 访问外部服务。请将同步请求的超时时间设为至少 120 秒。
2. 在应用运行时提供 [.env.example](.env.example) 中列出的环境变量。将 `APP_URL` 设为对外访问的 HTTPS 地址，不含路径。要保留现有的 Oura 连接，请沿用原来的 Oura 客户端、账号身份信息、数据库连接地址和**原始加密密钥 `TOKEN_ENCRYPTION_KEY`**。如果遗失了加密密钥，需要重新连接 Oura。更换 `SESSION_SECRET` 后需要重新登录，更换 `CRON_SECRET` 后需要更新定时任务的配置。
3. 如果使用托管数据库，请使用服务商提供的 TLS 连接字符串，并仅在服务端保存。一次只让一个运行中的实例使用同一条 Oura 连接，以免多个实例同时刷新令牌。
4. 将 `YOUR-HOST` 替换为实际域名，在 Oura 中登记完整的回调地址 `https://YOUR-HOST/api/oura/callback`。确保应用通过 HTTPS 提供服务。如需限制访问来源，请在部署平台上设置 IP 访问规则。
5. 在项目根目录运行以下命令。构建时需要安装开发依赖。数据库迁移会创建缺失的表，可以重复执行。

```sh
npm ci --include=dev
npm run build
npm run db:migrate
npm start
```

应用通过环境变量 `PORT` 读取监听端口，默认值为 `3000`。如果应用和反向代理在同一台服务器上，请使用 `npm start -- --hostname 127.0.0.1` 启动应用。

如果使用 Docker 运行应用并连接外部 PostgreSQL 数据库，请将上述配置写入私有文件 `.env.deploy`，然后运行以下命令。

```sh
docker build -t health .
docker run --rm --env-file .env.deploy health npm run db:migrate
docker run -d --restart unless-stopped --env-file .env.deploy -p 127.0.0.1:3000:3000 health
```

## 使用新数据库部署

如果使用托管 PostgreSQL，请新建数据库并按照上一节的步骤部署。如果希望通过 Docker Compose 同时运行应用和 PostgreSQL 17，请选择带有持久化磁盘的服务器，在新克隆的项目目录中运行以下命令。

```sh
umask 077
cp .env.example .env.compose
printf '\nPOSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> .env.compose
```

编辑 `.env.compose`，填写网站的 HTTPS 地址、Oura 配置和各自独立的密钥。请将 `DATABASE_URL` 留空，Compose 会使用刚生成的十六进制密码自动设置连接字符串。只要还在使用这个数据卷，就要妥善保管该密码。

```sh
docker compose --env-file .env.compose build
docker compose --env-file .env.compose run --rm web npm run db:migrate
docker compose --env-file .env.compose up -d
```

将反向代理的请求转发到 `127.0.0.1:3000`。PostgreSQL 端口不会对外开放。请保留命名数据卷，**不要运行 `docker compose down -v`**，以免删除数据库。连接 Oura 后，逐月打开看板即可获取仍可查询的历史记录。如需完整还原某个时间点的数据，请使用数据库备份。

## 单独备份和恢复历史数据

删除或迁移原数据库之前，请先停止写入并创建一份私有备份。PostgreSQL 客户端工具的主版本应与源数据库服务器相同或更高。

分别为备份和恢复命令配置 libpq 连接参数。例如，可以在私有的服务配置文件中定义 `health_source`（源数据库）和 `health_empty_target`（空的目标数据库），并将凭据保存在受保护的密码文件中。请使用数据库直连地址。备份文件包含个人数据和加密的令牌，请将其保存在项目目录之外的加密存储空间中。

```sh
umask 077
PGSERVICE=health_source pg_dump -Fc --no-owner --no-acl \
  -t public.health_connections -t public.health_months -t public.health_sessions \
  --exclude-table-data=public.health_sessions -f "$HOME/health-$(date +%Y%m%d-%H%M%S).dump"
```

请在运行数据库迁移之前将备份恢复到**空的目标数据库**。将下面的示例文件名替换为实际的备份文件路径。

```sh
PGSERVICE=health_empty_target pg_restore --dbname='service=health_empty_target' \
  --single-transaction --no-owner --no-acl "$HOME/health-TIMESTAMP.dump"
```

比较两个数据库中保存的月份数量和日期范围，然后登录看板，抽查几个月的历史数据。在确认恢复成功之前，请保留源数据库。备份不包含浏览器会话数据。

## 验证部署并设置定时同步

- 打开首页。未登录时，`/api/dashboard` 应返回示例数据和新的回调地址。使用指定的 Oura 账号登录后，检查历史数据。访问 `/api/cron/sync` 时，如果没有提供 Bearer 令牌，接口应返回 HTTP 401。
- Vercel 会读取 [vercel.json](vercel.json)。如果使用其他平台，请配置私有定时任务，每天在 UTC 18:00（北京时间次日凌晨 2 点）发送一次 GET 请求。从定时任务的密钥存储中读取 `APP_URL` 和 `CRON_SECRET`。配置防火墙时，只允许定时任务访问这个同步接口。即使 HTTP 请求成功，也要检查返回的 JSON，确认 `status` 的值为 `ok`。

```sh
curl --fail --silent --show-error --max-time 130 \
  -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/sync"
```

请确保同一时间只有一个定时任务在运行。应用也支持手动刷新。切勿将环境配置文件、数据库备份或真实健康数据提交到 Git。
