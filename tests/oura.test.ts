import { test } from "node:test";
import assert from "node:assert/strict";
import { collection, freshTokens } from "../lib/oura";

test("Oura collection follows pagination with auth header and fixed date range", async () => {
  const original = global.fetch;
  const calls: URL[] = [];
  global.fetch = async (input, init) => {
    const url = new URL(String(input));
    calls.push(url);
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      "Bearer private-token",
    );
    assert.equal(
      (init?.headers as Record<string, string>)["User-Agent"],
      "health-dashboard/0.1",
    );
    return Response.json(
      calls.length === 1
        ? { data: [{ day: "2026-10-01" }], next_token: "page2" }
        : { data: [{ day: "2026-10-02" }], next_token: null },
    );
  };
  try {
    assert.equal(
      (
        await collection(
          "daily_sleep",
          "private-token",
          "2026-10-01",
          "2026-11-01",
        )
      ).length,
      2,
    );
    assert.equal(calls[1].searchParams.get("next_token"), "page2");
    assert.equal(calls[1].searchParams.get("start_date"), "2026-10-01");
  } finally {
    global.fetch = original;
  }
});
test("repeated pagination tokens fail instead of looping forever", async () => {
  const original = global.fetch;
  global.fetch = async () =>
    Response.json({ data: [], next_token: "repeated" });
  try {
    await assert.rejects(
      () => collection("sleep", "token", "2026-10-01", "2026-11-01"),
      /repeated pagination/,
    );
  } finally {
    global.fetch = original;
  }
});
test("concurrent refreshes reuse a rotated token and retain owner identity", async () => {
  const original = global.fetch;
  let count = 0;
  global.fetch = async () => {
    count++;
    return Response.json({
      access_token: "new-access",
      refresh_token: "new-refresh",
      expires_in: 3600,
    });
  };
  const expired = {
    access_token: "old-access",
    refresh_token: "test-refresh-concurrent",
    expires_at: 0,
    owner_id: "owner",
    owner_email: "alex@example.com",
  };
  try {
    const results = await Promise.all([
      freshTokens(expired),
      freshTokens(expired),
    ]);
    assert.equal(count, 1);
    assert.equal(results[1].refresh_token, "new-refresh");
    assert.equal(results[1].owner_email, "alex@example.com");
  } finally {
    global.fetch = original;
  }
});
