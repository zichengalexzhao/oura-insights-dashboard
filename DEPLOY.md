# Redeploying Health

The private GitHub repository holds the UI, API routes, OAuth and sync logic, locked dependencies and schema. Health records live in Postgres. Secrets stay in a private secret manager. Pausing the original site leaves the database separate.

## Restore with an existing database

1. Clone `main`. Use Node.js 24 with npm and a host that supports a persistent Node process, outbound PostgreSQL TCP and HTTPS. Allow at least 120 seconds for a sync request.
2. Supply the variables from [.env.example](.env.example) at runtime. Set `APP_URL` to the public HTTPS origin without a path. Use the same Oura client, owner identity, database URL and **original TOKEN_ENCRYPTION_KEY** to retain the connection. If that key is lost, reconnect Oura. New session and cron secrets require signing back in and updating your scheduler.
3. For a hosted database use the provider's TLS connection string. Keep the URL server-side. Point only one active deployment at the live Oura connection to avoid competing token refreshes.
4. Register the exact `https://YOUR-HOST/api/oura/callback` in Oura. Put the app behind HTTPS and recreate the private IP restriction at the new host if desired. The original Vercel firewall stays on Vercel.
5. Run the following from the checkout. Install build dependencies including dev dependencies. The migration creates missing tables and can be repeated.

```sh
npm ci --include=dev
npm run build
npm run db:migrate
npm start
```

The web process uses `PORT` (default 3000). On a single server behind a local proxy, use `npm start -- --hostname 127.0.0.1`. For Docker with external Postgres, create a private `.env.deploy` with the same settings and run

```sh
docker build -t health .
docker run --rm --env-file .env.deploy health npm run db:migrate
docker run -d --restart unless-stopped --env-file .env.deploy -p 127.0.0.1:3000:3000 health
```

## Start with a new database

For managed Postgres use the steps above with a fresh database. For bundled PostgreSQL 17, use Docker Compose on a server with persistent disk. In a fresh checkout run

```sh
umask 077
cp .env.example .env.compose
printf '\nPOSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> .env.compose
```

Edit `.env.compose` to supply your HTTPS origin, Oura settings and independent secrets. Leave DATABASE_URL empty. Compose sets it internally using the hex password. Retain that password for the lifetime of the volume.

```sh
docker compose --env-file .env.compose build
docker compose --env-file .env.compose run --rm web npm run db:migrate
docker compose --env-file .env.compose up -d
```

The proxy should forward to 127.0.0.1:3000. Postgres has no published port. Keep the named volume and avoid `down -v`. Connect Oura and open months to fetch available history. For exact historical snapshots use a database backup.

## Preserve historical data separately

Before deleting or moving the original database, stop writes and take a private backup. Use PostgreSQL client tools matching the source server major version or newer. Configure libpq connection settings separately for each command (for example, private service profiles named health_source and health_empty_target with credentials in a protected password file). Use a direct endpoint. Store the dump on encrypted storage outside the checkout. It contains personal data and encrypted tokens.

```sh
umask 077
PGSERVICE=health_source pg_dump -Fc --no-owner --no-acl \
  -t public.health_connections -t public.health_months -t public.health_sessions \
  --exclude-table-data=public.health_sessions -f "$HOME/health-$(date +%Y%m%d-%H%M%S).dump"
```

Restore only into an empty target database before running migrations. Replace the filename with the actual dump path.

```sh
PGSERVICE=health_empty_target pg_restore --dbname='service=health_empty_target' \
  --single-transaction --no-owner --no-acl "$HOME/health-TIMESTAMP.dump"
```

Compare month counts and date ranges on both databases, then check several saved months after signing in. Keep the source until verified. Browser sessions are excluded.

## Verify and schedule

- Open the homepage. Signed out, `/api/dashboard` should return demo data and the new callback URL. Sign in as the owner and check history. A missing bearer token on `/api/cron/sync` must return 401.
- Vercel reads [vercel.json](vercel.json). Elsewhere schedule one daily GET at 18:00 UTC with a private scheduler. Inject APP_URL and CRON_SECRET from its secret store. Allow the scheduler through the firewall only for this route. Check for an OK status in the JSON response, including when HTTP succeeds.

```sh
curl --fail --silent --show-error --max-time 130 \
  -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/sync"
```

Keep only one scheduler active. The app also supports manual refresh. Never publish environment files, database dumps or real readings in Git.
