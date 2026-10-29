import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregate, demoDays, monthRange } from "../lib/data";

test("month ranges handle leap years, December rollover and reject invalid input", () => {
  assert.deepEqual(monthRange("2024-02"), {
    start: "2024-02-01",
    end: "2024-03-01",
    length: 29,
  });
  assert.equal(monthRange("2026-12").end, "2027-01-01");
  for (const invalid of ["2026-13", "2026-2", "2026-01-01", "foo", "1999-01"])
    assert.throws(() => monthRange(invalid));
});
test("sample days are deterministic and future dates have no fabricated readings", () => {
  assert.deepEqual(demoDays("2024-02"), demoDays("2024-02"));
  assert.equal(
    demoDays("2100-01").filter((d) => d.sleepScore !== null).length,
    0,
  );
});
test("aggregation uses the longest main sleep, preserves zeros and leaves missing readings null", () => {
  const days = aggregate("2026-10", {
    daily_sleep: [{ day: "2026-10-01", score: 90 }],
    daily_activity: [{ day: "2026-10-01", score: 0, steps: 0 }],
    sleep: [
      {
        day: "2026-10-01",
        type: "long_sleep",
        total_sleep_duration: 20000,
        average_hrv: 40,
      },
      {
        day: "2026-10-01",
        type: "long_sleep",
        total_sleep_duration: 28000,
        average_hrv: 60,
      },
      {
        day: "2026-10-01",
        type: "sleep",
        total_sleep_duration: 1000,
        average_hrv: 10,
      },
    ],
    daily_stress: [{ day: "2026-10-01", stress_high: 0, recovery_high: 3600 }],
  });
  assert.equal(days[0].sleepSeconds, 28000);
  assert.equal(days[0].hrv, 60);
  assert.equal(days[0].stressSeconds, 0);
  assert.equal(days[0].steps, 0);
  assert.equal(days[0].readinessScore, null);
  assert.equal(days[1].sleepSeconds, null);
});
