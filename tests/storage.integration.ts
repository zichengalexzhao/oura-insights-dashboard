import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { storage, type Owner } from "../lib/store";
import { withDatabase } from "../lib/db";
import { syncMonth } from "../lib/sync";
loadEnvConfig(process.cwd());
test("Postgres persists identities, coordinates rotation across clients, retains data on partial sync and revokes sessions", async () => {
  if (!process.env.DATABASE_URL)
    throw new Error(
      "Set DATABASE_URL to the dedicated test/health project before running test:db.",
    );
  const oldEnv = { ...process.env };
  const originalFetch = global.fetch;
  const owner_id = `integration-${randomUUID()}`;
  process.env.OURA_OWNER_ID = owner_id;
  process.env.OURA_OWNER_EMAIL = "integration@example.invalid";
  let tokenCalls = 0;
  let failSleep = false;
  let dataCalls = 0;
  global.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/oauth/token")) {
      tokenCalls++;
      await new Promise((resolve) => setTimeout(resolve, 30));
      return Response.json({
        access_token: "new-test-access",
        refresh_token: "new-test-refresh",
        expires_in: 3600,
      });
    }
    dataCalls++;
    if (failSleep && url.includes("/daily_sleep"))
      return new Response("", { status: 502 });
    if (url.includes("/daily_sleep"))
      return Response.json({ data: [{ day: "2026-09-01", score: 87 }] });
    return Response.json({ data: [] });
  };
  try {
    const identity = await storage.connect({
      owner_id,
      owner_email: process.env.OURA_OWNER_EMAIL,
      access_token: "old-test-access",
      refresh_token: "old-test-refresh",
      expires_at: 0,
    });
    const owner = (await storage.session(identity)) as Owner;
    assert.ok(owner);
    const tokens = await Promise.all([
      storage.tokens(owner),
      storage.tokens(owner),
    ]);
    assert.equal(tokenCalls, 1);
    assert.equal(tokens[0].refresh_token, "new-test-refresh");
    assert.equal(tokens[1].refresh_token, "new-test-refresh");
    const first = await syncMonth(owner, "2026-09");
    assert.equal(first.status, "synced");
    const saved = await storage.month(owner, "2026-09");
    assert.equal(saved.collections.daily_sleep[0].score, 87);
    assert.ok(saved.lastSyncedAt);
    const previousCalls = dataCalls;
    assert.equal((await syncMonth(owner, "2026-09")).status, "recent");
    assert.equal(dataCalls, previousCalls);
    await withDatabase((client) =>
      client.query(
        "UPDATE health_months SET last_attempt_at=now()-interval '16 minutes' WHERE owner_id=$1",
        [owner_id],
      ),
    );
    failSleep = true;
    assert.equal((await syncMonth(owner, "2026-09")).status, "partial");
    const partial = await storage.month(owner, "2026-09");
    assert.equal(partial.collections.daily_sleep[0].score, 87);
    assert.equal(
      new Date(partial.lastSyncedAt!).getTime(),
      new Date(saved.lastSyncedAt!).getTime(),
    );
    await storage.disconnect(owner);
    assert.equal(await storage.session(identity), null);
    await assert.rejects(() => storage.tokens(owner));
    const identity2 = await storage.connect({
      owner_id,
      owner_email: process.env.OURA_OWNER_EMAIL,
      access_token: "reconnected-test-access",
      refresh_token: "reconnected-test-refresh",
      expires_at: Date.now() + 3600000,
    });
    const owner2 = await storage.session(identity2);
    assert.ok(owner2);
    assert.notEqual(owner2.generation, owner.generation);
    assert.equal(await storage.session(identity), null);
    assert.equal(
      (await storage.month(owner2, "2026-09")).collections.daily_sleep[0].score,
      87,
    );
  } finally {
    global.fetch = originalFetch;
    // Delete only the synthetic owner created by this test; foreign keys clean its test rows.
    await withDatabase((client) =>
      client.query("DELETE FROM health_connections WHERE owner_id=$1", [
        owner_id,
      ]),
    );
    process.env = oldEnv;
  }
});
