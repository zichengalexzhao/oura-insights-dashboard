# Health

A private, personal Oura dashboard for **health.zichengalexzhao.com**. The initial version includes a daily overview, sleep, stress, activity, monthly calendar, trends, and CSV export. Sample data lets you review the design before connecting your ring.

## Run locally

```sh
npm install
cp .env.example .env.local
npm run dev
```

Open http://127.0.0.1:3000. No credentials are needed to explore the labeled sample data. Real Oura data requires the connection setup below.

## Connect your Oura account

1. Create an OAuth application in the [Oura developer portal](https://cloud.ouraring.com/oauth/applications).
2. Register `http://127.0.0.1:3000/api/oura/callback` as a redirect URI. If you use localhost instead, set `APP_URL` and the registered URI to exactly match.
3. Set the client ID, client secret, owner identity, application URL, and session encryption secret in `.env.local`. See `.env.example` for exact names. Generate a session secret with `openssl rand -base64 32`.
4. Restart the dev server and select **Connect Oura**. Consent happens on Oura's website; this app never needs your Oura password.

Live OAuth and API access must be verified with your account. Availability depends on the data exposed by Oura, granted permissions, ring syncing, and membership. Missing measurements are shown as missing rather than estimated. This app summarizes wearable measurements and does not provide medical guidance.

## Privacy and storage

The GitHub repository is private. Local configuration, build output, and dependencies are excluded from Git. Oura access and refresh tokens are held in encrypted, HttpOnly session cookies; secrets stay on the server. Real health responses are not cached. Owner identity validation restricts successful connections to the configured account.

This first version reads history directly from Oura when requested. It does not yet maintain a durable health database or background sync. Disconnecting removes the local session; permissions can also be removed in your Oura account. Clearing browser cookies requires reconnecting. Do not rotate `SESSION_SECRET` unless you intend to invalidate existing sessions.

## Verify

```sh
npm test
npm run typecheck
npm run build
```

## Domain and deployment

The intended address is `https://health.zichengalexzhao.com`. This is a subdomain of your existing domain; you do not need to buy another domain.

For a first deployment, use a single Node.js server that supports Next.js server routes and encrypted cookies. Token refresh deduplication is currently in-process; multiple instances or serverless workers require a shared, durable token store before deployment to avoid rotating the same refresh token twice. Import the private GitHub repository, add the environment variables as server secrets, and deploy. A static-only host cannot run the Oura integration.

1. Add `health.zichengalexzhao.com` as a custom domain in the chosen host.
2. Copy the exact DNS record supplied by that host into your domain provider's DNS settings (possibly Squarespace). Change only the `health` record; retain existing website and email records.
3. Wait for the host to confirm DNS and HTTPS.
4. Set `APP_URL=https://health.zichengalexzhao.com` and register `https://health.zichengalexzhao.com/api/oura/callback` in your Oura application.
5. Reconnect Oura on the production domain and verify that another account cannot connect.

Repository privacy does not make a deployed URL private. The current app permits visitors to view sample data and the sign-in entry point; real data requires the owner session. Add a host access restriction if you want the entire site hidden. The initial build is local only; no DNS records or public deployment have been created.

## Project structure

- `app/page.tsx`, `app/globals.css`: responsive dashboard and interactions
- `app/api/`: Oura authorization, callback, disconnect, and dashboard endpoints
- `lib/`: session encryption, Oura API client, and data normalization
- `tests/`: automated integration-boundary and data tests

Potential next steps after reviewing the design: durable encrypted storage, scheduled sync, comparisons across months, tags and habits, and additional Oura measurements. These are future work, not features of this initial build.
