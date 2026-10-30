import { test } from "node:test";
import assert from "node:assert/strict";
import { collection } from "../lib/oura";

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

test("time series split requests below Oura's 30-day cap without duplicate boundary samples", async () => {
  const original = global.fetch;
  const urls: URL[] = [];
  global.fetch = async (input) => {
    const url = new URL(String(input));
    urls.push(url);
    if (url.pathname.endsWith("personal_info"))
      return Response.json({ age: 30 });
    const from = url.searchParams.get("start_datetime");
    const end = url.searchParams.get("end_datetime");
    if (from && end) {
      assert.ok(Date.parse(end) - Date.parse(from) <= 30 * 86400000);
      return Response.json({
        data: [
          { timestamp: from, bpm: 60 },
          { timestamp: end, bpm: 80 },
        ],
      });
    }
    return Response.json({ data: [] });
  };
  try {
    const heart = await collection(
      "heartrate",
      "token",
      "2026-10-01",
      "2026-11-01",
    );
    const battery = await collection(
      "ring_battery_level",
      "token",
      "2026-10-01",
      "2026-11-01",
    );
    await collection("ring_configuration", "token", "2026-10-01", "2026-11-01");
    assert.deepEqual(
      await collection("personal_info", "token", "2026-10-01", "2026-11-01"),
      [{ age: 30 }],
    );
    assert.equal(heart.length, 2);
    assert.equal(battery.length, 2);
    assert.equal(new Set(heart.map((r) => r.timestamp)).size, 2);
    assert.equal(
      urls[0].searchParams.get("start_datetime"),
      "2026-10-01T00:00:00.000Z",
    );
    assert.equal(
      urls[1].searchParams.get("end_datetime"),
      "2026-11-02T00:00:00.000Z",
    );
    assert.equal(urls[4].search, "");
    assert.equal(urls[5].search, "");
  } finally {
    global.fetch = original;
  }
});
