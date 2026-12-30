# Oura Insights Dashboard

**English** · [简体中文](README.zh-CN.md)

Explore your Oura Ring data in a dashboard you host yourself. See how last night’s sleep lines up with today’s readiness, compare active days with restful ones, or export a month of daily readings as CSV.

[Try the demo](#try-the-demo) · [Connect your ring](#connect-your-ring) · [Time zones](#time-zones) · [Deploy with Node.js or Docker](DEPLOY.md)

## Try the demo

All you need is **Node.js 24**, npm and Git. A fresh checkout opens with sample data, so you can explore before setting up PostgreSQL or registering an Oura app.

```sh
git clone https://github.com/zichengalexzhao/oura-insights-dashboard.git
cd oura-insights-dashboard
npm ci
npm run dev
```

Open **[http://127.0.0.1:3000](http://127.0.0.1:3000)**. Look for **Preview workspace**, pick a day in **Sleep**, then switch to **Stress** or **Activity**. Choose **Export data** to see the CSV format.

## Connect your ring

Each installation is for **one Oura account**. You’ll need access to the Oura API and a dedicated PostgreSQL database. If you prefer to run the app and database together, follow the [Docker Compose setup](DEPLOY.md#start-with-a-new-database).

### 1. Register your Oura app

Create an app in the [Oura developer portal](https://cloud.ouraring.com/oauth/applications). For local development, register this exact redirect URI and open the dashboard using the same host.

```text
http://127.0.0.1:3000/api/oura/callback
```

### 2. Configure your copy

Stop the development server with Ctrl+C. From the project folder, create your local settings file if you don’t already have one.

```sh
cp -n .env.example .env.local
```

Edit `.env.local` using the [example file](.env.example) as a checklist.

| Setting                                   | What to enter                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `APP_URL`                                 | Keep `http://127.0.0.1:3000` for local development. Use your HTTPS origin in production.           |
| `DATABASE_URL`                            | Your PostgreSQL connection string. A local database or a managed service such as Neon works.       |
| `OURA_CLIENT_ID` and `OURA_CLIENT_SECRET` | Credentials from the app you registered.                                                           |
| `OURA_OWNER_EMAIL`                        | The email address on your Oura account. Leave `OURA_OWNER_ID` blank unless you want to check both. |
| `SESSION_SECRET`                          | A random secret for browser sessions.                                                              |
| `TOKEN_ENCRYPTION_KEY`                    | A separate random key for stored Oura tokens. Keep a secure copy for future restores.              |
| `CRON_SECRET`                             | A third random secret if you want scheduled updates.                                               |

Run `openssl rand -hex 32` once per secret to generate independent values for the last three rows. Keep credentials, database backups and exported readings out of Git.

### 3. Create the tables and sign in

```sh
npm run db:migrate
npm run dev
```

Reopen [the dashboard](http://127.0.0.1:3000), choose **Connect Oura** and approve access. The status changes to **Oura connected**. Open earlier months to import their history on demand.

## Using your data

- **Explore more measurements.** Open **More Oura data** for available readings such as blood oxygen, resilience, cardiovascular age, workouts and ring battery history. Availability depends on your ring, account and permissions.
- **Refresh a month.** Manual refresh has a 15-minute cooldown. If a collection fails to sync, its previous readings are kept and the dashboard shows a warning.
- **Schedule daily updates.** The [scheduled sync](DEPLOY.md#verify-and-schedule) refreshes the current and previous months. Vercel uses [vercel.json](vercel.json). Other hosts need a scheduler. See [Time zones](#time-zones) for how the app selects months.
- **Disconnect.** Under **Settings & connection**, choose **Disconnect Oura** to remove stored tokens, end browser sessions and stop future syncs. Saved history stays in PostgreSQL. You can also revoke the app grant in Oura.

## Time zones

The calendar opens on **your browser’s local date**. The server uses **Pacific time** (`America/Los_Angeles`, including daylight saving time) to decide which months to sync. If it’s already June 1 in Shanghai but still May 31 in Los Angeles, the calendar can show June while the scheduled job refreshes May and April.

The dashboard keeps dates supplied by Oura (`day` or `start_day`). When it needs to derive a date from a timestamp, it uses Pacific time. The [Vercel schedule](vercel.json) runs at 18:00 UTC, independently of this date calculation.

### Use another time zone

Changing zones currently requires a code change. Setting `APP_TIMEZONE` in `.env.local` has no effect.

1. Replace `America/Los_Angeles` with an IANA time zone such as `Asia/Shanghai` in [server dates](lib/data.ts), [sync logic](lib/sync.ts) and [More Oura data](app/more-health.tsx). To keep the calendar in that zone when traveling, also update `localDay` in [the dashboard](app/page.tsx).
2. Check [the Oura request window](lib/oura.ts) for heart rate and battery data. For zones east of UTC, start the request one day earlier in UTC so the first hours of the local month are included. Keep the local month filter in place.
3. Update the [boundary tests](tests/sync.test.ts), run `npm test` and rebuild. Refresh affected months to regroup saved readings. Changing the code alone leaves existing summaries unchanged.

## Deploy or move hosts

The Next.js frontend and API run together. The [deployment guide](DEPLOY.md) covers Node.js, Docker, PostgreSQL backup and restore, HTTPS callbacks and scheduling. The repository contains the schema. Back up your database and secrets separately to preserve your history.

## Development

| Command             | Purpose                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `npm test`          | Run unit and route tests with simulated data.                                                   |
| `npm run typecheck` | Check TypeScript.                                                                               |
| `npm run build`     | Create a production build.                                                                      |
| `npm run test:db`   | Test storage and sync against a migrated, disposable PostgreSQL database with test credentials. |

Start with [the dashboard](app/page.tsx), [API routes](app/api), [Oura sync](lib/sync.ts) or [database migrations](db/migrations).

This independent project is unaffiliated with Oura. It summarizes wearable data for personal use and does not provide medical advice.
