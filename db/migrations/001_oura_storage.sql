-- Applied explicitly by npm run db:migrate; never during a page request or build.
CREATE TABLE IF NOT EXISTS health_connections (
  owner_id text PRIMARY KEY,
  owner_email text,
  encrypted_tokens text,
  generation uuid NOT NULL DEFAULT gen_random_uuid(),
  reconnect_required boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS health_sessions (
  session_hash text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES health_connections(owner_id) ON DELETE CASCADE,
  generation uuid NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS health_sessions_owner_idx ON health_sessions(owner_id);
CREATE TABLE IF NOT EXISTS health_months (
  owner_id text NOT NULL REFERENCES health_connections(owner_id) ON DELETE CASCADE,
  month text NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  collections jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_attempt_at timestamptz,
  last_synced_at timestamptz,
  PRIMARY KEY(owner_id, month)
);
-- No anonymous/public access: only server credentials can read these tables.
REVOKE ALL ON health_connections, health_sessions, health_months FROM PUBLIC;
