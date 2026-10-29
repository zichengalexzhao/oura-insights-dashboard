import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mergeCollections,
  summarize,
  ENDPOINTS,
  recentMonths,
} from "../lib/sync";
import { OuraError } from "../lib/oura";
import { encryptTokens, decryptTokens } from "../lib/vault";
import { authorized } from "../app/api/cron/sync/route";
import { ownerAllowed, sessionHash } from "../lib/store";
test("partial sync retains failed collections and replaces successful empty collections", () => {
  const prior = {
    daily_sleep: [{ day: "2026-10-01", score: 88 }],
    daily_readiness: [{ day: "2026-10-01", score: 90 }],
  };
  const results = ENDPOINTS.map((name) =>
    name === "daily_sleep"
      ? {
          status: "rejected" as const,
          reason: new OuraError("Sleep unavailable", 502),
        }
      : { status: "fulfilled" as const, value: [] },
  );
  const { merged, warnings, succeeded } = mergeCollections(
    prior,
    results,
    "2026-10",
  );
  assert.deepEqual(merged.daily_sleep, prior.daily_sleep);
  assert.deepEqual(merged.daily_readiness, []);
  assert.equal(succeeded, 4);
  assert.deepEqual(warnings, ["Sleep unavailable"]);
});
test("stored summaries exclude personal fields and high-volume sleep arrays", () => {
  const result = summarize("sleep", [
    {
      day: "2026-10-01",
      type: "long_sleep",
      total_sleep_duration: 27000,
      heart_rate: { items: [1, 2, 3] },
      email: "private",
      average_hrv: 45,
    },
  ]);
  assert.deepEqual(result, [
    {
      day: "2026-10-01",
      type: "long_sleep",
      total_sleep_duration: 27000,
      average_hrv: 45,
    },
  ]);
});
test("token vault encrypts persistently and rejects tampering and wrong keys", () => {
  const before = process.env.TOKEN_ENCRYPTION_KEY;
  process.env.TOKEN_ENCRYPTION_KEY =
    "test-key-at-least-thirty-two-characters-long";
  try {
    const sealed = encryptTokens({ refresh_token: "secret" });
    assert.ok(!sealed.includes("secret"));
    assert.deepEqual(decryptTokens(sealed), { refresh_token: "secret" });
    const parts = sealed.split(".");
    parts[3] = (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);
    assert.throws(() => decryptTokens(parts.join(".")));
    process.env.TOKEN_ENCRYPTION_KEY =
      "a-different-key-with-at-least-thirty-two-characters";
    assert.throws(() => decryptTokens(sealed));
  } finally {
    if (before === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = before;
  }
});
test("daily sync authentication fails closed", () => {
  const before = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  assert.equal(authorized(null), false);
  assert.equal(authorized("Bearer undefined"), false);
  process.env.CRON_SECRET = "a".repeat(32);
  assert.equal(authorized(`Bearer ${"a".repeat(32)}`), true);
  assert.equal(authorized(`Bearer ${"b".repeat(32)}`), false);
  assert.equal(authorized("Bearer short"), false);
  if (before === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = before;
});
test("owner checks require configured identity and apply both checks when supplied", () => {
  const before = {
    id: process.env.OURA_OWNER_ID,
    email: process.env.OURA_OWNER_EMAIL,
  };
  delete process.env.OURA_OWNER_ID;
  delete process.env.OURA_OWNER_EMAIL;
  try {
    assert.equal(ownerAllowed({ owner_id: "owner" }), false);
    process.env.OURA_OWNER_EMAIL = "Alex@example.com";
    assert.equal(
      ownerAllowed({ owner_id: "owner", owner_email: "alex@example.com" }),
      true,
    );
    process.env.OURA_OWNER_ID = "other";
    assert.equal(
      ownerAllowed({ owner_id: "owner", owner_email: "alex@example.com" }),
      false,
    );
    assert.notEqual(sessionHash("one"), sessionHash("two"));
    assert.equal(recentMonths().length, 2);
  } finally {
    if (before.id === undefined) delete process.env.OURA_OWNER_ID;
    else process.env.OURA_OWNER_ID = before.id;
    if (before.email === undefined) delete process.env.OURA_OWNER_EMAIL;
    else process.env.OURA_OWNER_EMAIL = before.email;
  }
});
