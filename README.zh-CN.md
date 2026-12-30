# Oura Insights Dashboard

[English](README.md) · **简体中文**

自己部署一个 Oura 戒指数据看板，看看昨晚的睡眠和今天的准备度有什么关联，比较运动日和休息日的身体状态，或把整个月的每日数据导出为 CSV 文件。

[体验示例](#体验示例) · [连接戒指](#连接戒指) · [时区说明](#时区说明) · [使用 Node.js 或 Docker 部署](DEPLOY.md)

## 体验示例

只需安装 **Node.js 24**、npm 和 Git。首次启动时，看板会显示示例数据。你可以先试用，再决定是否配置 PostgreSQL 和注册 Oura 应用。

```sh
git clone https://github.com/zichengalexzhao/oura-insights-dashboard.git
cd oura-insights-dashboard
npm ci
npm run dev
```

打开 **[http://127.0.0.1:3000](http://127.0.0.1:3000)**。看到 **Preview workspace** 就表示你正在浏览示例数据。在 **Sleep**（睡眠）中选一天，再切换到 **Stress**（压力）或 **Activity**（活动）。点击 **Export data** 可下载 CSV 文件，查看导出格式。

## 连接戒指

每套部署供**一个 Oura 账号**使用。你需要有 Oura API 访问权限，并为看板准备一个独立的 PostgreSQL 数据库。如果想把应用和数据库一起部署，可以使用 [Docker Compose](DEPLOY.md#start-with-a-new-database)。

### 1. 注册 Oura 应用

前往 [Oura 开发者平台](https://cloud.ouraring.com/oauth/applications) 创建应用。在本地开发时，请将下面的完整地址填入重定向 URI，并用同一个主机地址打开看板。注意不要混用 `127.0.0.1` 和 `localhost`。

```text
http://127.0.0.1:3000/api/oura/callback
```

### 2. 配置本地环境

按 Ctrl+C 停止开发服务器。如果项目目录中还没有 `.env.local`，请在该目录下运行以下命令。

```sh
cp -n .env.example .env.local
```

参照[示例文件](.env.example)编辑 `.env.local`。

| 环境变量 | 填写内容 |
| --- | --- |
| `APP_URL` | 本地开发保留 `http://127.0.0.1:3000`。正式部署时填写网站的 HTTPS 地址，不含路径。 |
| `DATABASE_URL` | PostgreSQL 连接字符串。可以使用本地数据库，也可以使用 Neon 等托管服务。 |
| `OURA_CLIENT_ID` 和 `OURA_CLIENT_SECRET` | 在 Oura 开发者平台创建应用后获得的客户端 ID 和密钥。 |
| `OURA_OWNER_EMAIL` | Oura 账号使用的邮箱。如果还想同时核对用户 ID，可填写 `OURA_OWNER_ID`，否则留空。 |
| `SESSION_SECRET` | 用于保护浏览器会话的随机密钥。 |
| `TOKEN_ENCRYPTION_KEY` | 用于加密 Oura 令牌的独立密钥。请妥善备份，以便日后恢复。 |
| `CRON_SECRET` | 如需定时同步，请为定时任务单独生成一个密钥。 |

为最后三项分别运行一次 `openssl rand -hex 32`，每项使用不同的生成结果。请勿将密钥、数据库备份或导出的健康数据提交到 Git。

### 3. 创建数据表并登录

```sh
npm run db:migrate
npm run dev
```

重新打开[看板](http://127.0.0.1:3000)，点击 **Connect Oura** 并完成授权。连接成功后，状态会变为 **Oura connected**。想查看历史数据时，打开相应月份即可按需导入。

## 查看和管理数据

- **查看其他指标**。打开 **More Oura data**，查看血氧、抗压能力、心血管年龄、训练记录和戒指电量历史等数据。可用指标取决于戒指型号、账号和授权范围。
- **刷新当月数据**。手动刷新后需等待 15 分钟才能再次刷新该月。如果某类数据同步失败，看板会保留该类数据的上次记录，并显示提示。
- **设置每日同步**。[定时任务](DEPLOY.md#verify-and-schedule)会刷新本月和上个月的数据。Vercel 使用 [vercel.json](vercel.json)，其他平台需要另行配置定时任务。月份的计算方式见[时区说明](#时区说明)。
- **断开连接**。进入 **Settings & connection**，点击 **Disconnect Oura**。系统会移除已保存的令牌、结束所有浏览器会话并停止后续同步。历史数据仍保存在 PostgreSQL 中。你也可以在 Oura 账号中撤销应用授权。

## 时区说明

日历默认显示**浏览器所在时区的日期**。服务器按**美国太平洋时间**（`America/Los_Angeles`，自动调整夏令时）选择要同步的月份。例如，上海已是 6 月 1 日时，洛杉矶可能仍是 5 月 31 日。此时看板可以显示 6 月，而定时任务刷新的是 5 月和 4 月。

如果 Oura 已提供日期（`day` 或 `start_day`），看板会沿用该日期。需要从时间戳推算日期时，看板使用美国太平洋时间。[Vercel 定时任务](vercel.json)每天在 UTC 18:00（北京时间次日凌晨 2 点）运行，执行时间与月份的计算方式相互独立。

### 改用其他时区

目前需要修改代码才能切换时区。在 `.env.local` 中设置 `APP_TIMEZONE` 暂时不会生效。

1. 将[服务器日期计算](lib/data.ts)、[同步逻辑](lib/sync.ts)和[更多 Oura 数据](app/more-health.tsx)中的 `America/Los_Angeles` 替换为目标时区的 IANA 名称，例如中国大陆使用 `Asia/Shanghai`。如果希望出差时日历也始终按该时区显示，还需修改[看板](app/page.tsx)中的 `localDay`。
2. 检查[心率和电量数据的请求时间范围](lib/oura.ts)。对于东八区等比 UTC 快的时区，请将请求的 UTC 起始时间提前一天，以免遗漏当地每月第一天凌晨的数据。保留按当地月份筛选记录的逻辑。
3. 更新[月初和月末的测试用例](tests/sync.test.ts)，运行 `npm test` 并重新构建应用。已有的汇总数据不会随代码修改自动更新，请刷新受影响的月份，让看板重新按日期归类。

## 部署与迁移

Next.js 前端和 API 在同一个服务中运行。[英文部署指南](DEPLOY.md)介绍了 Node.js 和 Docker 部署、PostgreSQL 备份与恢复、HTTPS 回调地址以及定时任务的配置方法。仓库包含数据库表结构。若要保留历史记录，请另行备份数据库和密钥。

## 开发与测试

| 命令 | 用途 |
| --- | --- |
| `npm test` | 使用模拟数据运行单元测试和路由测试。 |
| `npm run typecheck` | 检查 TypeScript 类型。 |
| `npm run build` | 构建生产版本。 |
| `npm run test:db` | 使用已建表的临时 PostgreSQL 数据库和测试凭据，验证数据存储与同步功能。 |

可以从[看板界面](app/page.tsx)、[API 路由](app/api)、[Oura 同步逻辑](lib/sync.ts)或[数据库迁移脚本](db/migrations)开始阅读代码。

本项目由独立开发者维护，与 Oura 官方无关联。看板仅供个人查看可穿戴设备数据，不提供医疗建议。
