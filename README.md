# Health

A personal React / Next.js dashboard for **health.zichengalexzhao.com**, backed by Neon Postgres and prepared for Vercel Hobby. Browse sleep, readiness, activity, stress, HRV, and heart rate by day or month, explore trends, and export CSV. No AI service, paid queue, or always-on worker is required.

## Run locally

```sh
npm install
# For new checkouts only; preserve any existing .env.local:
cp .env.example .env.local
npm run dev
```

Open http://127.0.0.1:3000. The labeled sample dashboard works without Oura credentials or a database. Secrets belong in ignored `.env.local`; never commit or paste them into issues.

## Database and Oura setup

1. Use a dedicated project in your existing Neon Free account. Copy its Postgres connection string to server-only `DATABASE_URL`.
2. Set separate random `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, and `CRON_SECRET` values (at least 32 characters each). Generate each with `openssl rand -hex 32`.
3. Run `npm run db:migrate` to create the tables. Migrations run explicitly, never during requests or builds.
4. Register an application in the [Oura developer portal](https://cloud.ouraring.com/oauth/applications). Add `http://127.0.0.1:3000/api/oura/callback` as its exact redirect URI.
5. Set `OURA_CLIENT_ID`, `OURA_CLIENT_SECRET`, `OURA_OWNER_EMAIL`, and `APP_URL`. The owner email must match the Oura account; `OURA_OWNER_ID` is an optional additional check. Restart the server and connect Oura.

Live access still requires your Oura application credentials, consent, and an eligible Oura account. Missing measurements remain missing. The dashboard summarizes wearable data and provides no medical advice.

## How data flows

1. Oura authorizes the configured owner through OAuth with PKCE and state validation.
2. Access/refresh tokens are encrypted with AES-256-GCM in `health_connections`. Browsers receive an encrypted identity cookie, and only a hash of its random session ID is stored in `health_sessions`.
3. Opening a month reads saved summaries from `health_months`. On its first visit, that month's summaries are imported from Oura. Older history is imported as you browse, rather than downloading all years at once.
4. Refresh requests update a selected month. A shared 15-minute cooldown and transaction-scoped advisory lock prevent duplicate work across browsers and serverless instances.
5. The daily Vercel job refreshes the current and previous calendar months. This bounded overlap picks up delayed/revised recent readings. Older corrections are picked up when manually refreshing that month.

A successful collection replaces its previous monthly snapshot, including upstream deletions. Failed collections retain their previous readings and show warnings. A partial failure does not claim a fully successful sync. Token refresh is serialized with a Postgres row lock and committed before data fetching, so a later data error does not roll back a newly rotated token.

The expanded dashboard imports 19 Oura collections: sleep, readiness, activity, stress, oxygen, cardiovascular age, VO₂ max, resilience, workouts, sessions, tags, notes, bedtime guidance, rest mode, heart rate, ring configuration, battery history, and selected personal profile fields. Heart-rate samples become hourly min/mean/max/count summaries; sleep/session arrays are summarized. The “More Oura data” section offers daily/monthly browsing, numeric trends, and detailed records. Versioned snapshots trigger one automatic import when an older month is opened after a data upgrade, then resume the shared 15-minute cooldown. No database migration is required. Saved readings are served even when Oura is temporarily unavailable. Database failures return errors rather than silently substituting sample readings for an authenticated owner.

## Privacy and disconnect

The repository is private. Database access and encryption secrets stay on the server. Health API responses use `private, no-store`; no health data is exposed through a public client-side database connection. Owner identity is verified before sessions are issued and whenever they are used.

**Disconnect Oura** removes the stored tokens, stops future scheduled syncing, and invalidates every browser session. Saved summaries remain in the private database for the same owner to access after reconnecting. This does not revoke the application grant at Oura; remove that separately in your Oura account if desired. There is no delete-history UI yet.

Browser sessions last 30 days. Scheduled syncing can continue without an open browser while the Oura grant remains valid. An invalid refresh grant requires reconnection. Losing `TOKEN_ENCRYPTION_KEY` requires reconnecting Oura; keep this key in your host's secret storage. Changing `SESSION_SECRET` signs browsers out.

## Current deployment

Production is live at https://health.zichengalexzhao.com with Oura connected. The dedicated Vercel project's firewall limits the health domain and its Vercel aliases to the configured home IPv4. Other projects and subdomains are unaffected. The exact cron path is exempt from the IP rule and still requires its secret bearer token. The owner session remains required for all real health data. Recovery information for a changed home IP is in the ignored `.data/ip-access-recovery.md` file.

## Free-tier deployment

Target **Neon Free + Vercel Hobby**, with no paid plan, upgrade, paid observability, or other add-on. Free allowances can change and are not unlimited; reaching a limit may interrupt service. This project does not purchase services or automatically upgrade plans. Domain renewal and any existing Oura subscription remain separate from hosting.

- Neon project: `health-dashboard` (`rough-tooth-48207244`), dedicated to this app; existing account verified Free. The provisioned project's reported database limit is 512 MiB and compute is capped at 0.25 CU.
- Vercel project: `health-zichengalexzhao-com` (`prj_Vs1uvlk5wdvN3fVrmwANrv13wJ0x`) in `Alex Zhao's projects`; user confirmed Hobby.
- Production Node.js version: 24.
- `vercel.json` schedules `/api/cron/sync` once daily at 18:00 UTC (11am PDT / 10am PST). Hobby timing is approximate within the scheduled hour. The current daily job is designed for one owner and two months.
- Set `CRON_SECRET` in Vercel; the endpoint rejects missing or invalid bearer credentials. A local server does not run this schedule automatically.
- The initial production deployment was created via source upload because Vercel's GitHub integration cannot currently see this private repository. Grant Vercel access to only this repository before enabling automatic Git deployments. The implementation lives on `feat/oura-dashboard`; `main` currently contains only the initialization commit.

For production, save all required variables from `.env.example` in Vercel's production environment. Set `APP_URL=https://health.zichengalexzhao.com`, add that domain to Vercel, and register `https://health.zichengalexzhao.com/api/oura/callback` in Oura. Use the exact DNS record shown in Vercel's domain settings in Squarespace; retain unrelated website and email records. Adding a domain in Vercel does not configure Squarespace DNS.

Vercel's default deployment protection has been preserved. Before making any deployment public, ensure real measurements still require an owner session. Repository privacy and website access are separate. Do not connect production database secrets to arbitrary preview branches.

## Verification

```sh
npm test           # isolated unit and route tests; no external data
npm run typecheck
npm run build
npm run test:db    # explicit Neon integration test, requires .env.local
```

`test:db` uses a randomly named synthetic owner, mocks Oura responses, verifies concurrent refresh rotation/persistence/partial sync/cooldown/disconnect, and removes only that owner's records afterward. It does not call Oura or modify real owner history. It is an explicit developer check, not part of the Vercel build.

## Structure

- `app/page.tsx`, `app/globals.css`: React dashboard
- `app/api/oura/`: OAuth and disconnect
- `app/api/dashboard/`: saved monthly measurements
- `app/api/sync/`: owner-authorized monthly refresh
- `app/api/cron/sync/`: secret-authorized daily job
- `lib/store.ts`, `lib/db.ts`, `lib/vault.ts`: Postgres persistence and token encryption
- `lib/sync.ts`, `lib/data.ts`, `lib/oura.ts`: synchronization and Oura normalization
- `db/migrations/`, `scripts/migrate.ts`: explicit schema setup

Future improvements include a resumable full-history import, additional Oura measurements, tags, habits, month comparisons, and a delete-history control.
