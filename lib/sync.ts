import { aggregate, monthRange, today } from "./data";
import { collection, OuraError } from "./oura";
import { withDatabase } from "./db";
import { lockMonth, storage, type Collections, type Owner } from "./store";
export const ENDPOINTS = [
  "daily_sleep",
  "daily_readiness",
  "daily_activity",
  "daily_stress",
  "sleep",
] as const;
const fields: Record<string, string[]> = {
  daily_sleep: ["day", "score"],
  daily_readiness: ["day", "score"],
  daily_activity: ["day", "score", "steps"],
  daily_stress: ["day", "stress_high", "recovery_high"],
  sleep: [
    "day",
    "type",
    "total_sleep_duration",
    "deep_sleep_duration",
    "rem_sleep_duration",
    "light_sleep_duration",
    "awake_time",
    "average_hrv",
    "lowest_heart_rate",
  ],
};
// Store only dashboard summaries, not bulky heart-rate arrays or personal profiles.
export function summarize(
  endpoint: string,
  rows: Collections[string],
): Collections[string] {
  return rows.map((row) =>
    Object.fromEntries(
      (fields[endpoint] || [])
        .filter((key) => key in row)
        .map((key) => [key, row[key]]),
    ),
  );
}
export function recentMonths() {
  const current = today().slice(0, 7);
  const d = new Date(`${current}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return [current, d.toISOString().slice(0, 7)];
}
export function mergeCollections(
  previous: Collections,
  results: PromiseSettledResult<Collections[string]>[],
  month: string,
) {
  const merged = { ...previous };
  const warnings: string[] = [];
  let succeeded = 0;
  results.forEach((result, i) => {
    const endpoint = ENDPOINTS[i];
    if (result.status === "fulfilled") {
      // Replace a successful collection, so upstream corrections and deletions appear.
      merged[endpoint] = summarize(
        endpoint,
        result.value.filter((row) => row.day?.startsWith(`${month}-`)),
      );
      succeeded++;
    } else {
      warnings.push(
        result.reason instanceof OuraError
          ? result.reason.message
          : `${endpoint.replaceAll("_", " ")} could not be refreshed. Previously saved readings are retained.`,
      );
    }
  });
  return { merged, warnings, succeeded };
}
export async function syncMonth(owner: Owner, month: string) {
  const range = monthRange(month);
  if (month > today().slice(0, 7))
    throw new Error("Future months cannot be synced.");
  const existing = await storage.month(owner, month);
  // Shared DB timestamp bounds upstream calls even across browsers/serverless workers.
  if (
    existing.lastAttemptAt &&
    Date.now() - new Date(existing.lastAttemptAt).getTime() < 15 * 60 * 1000
  )
    return { status: "recent" as const };
  const tokens = await storage.tokens(owner);
  return withDatabase(async (client) => {
    const result = await lockMonth(client, owner, month, async () => {
      const { rows } = await client.query(
        "SELECT * FROM health_months WHERE owner_id=$1 AND month=$2",
        [owner.owner_id, month],
      );
      const prior = rows[0];
      if (
        prior?.last_attempt_at &&
        Date.now() - new Date(prior.last_attempt_at).getTime() < 15 * 60 * 1000
      )
        return { status: "recent" as const };
      const signal = AbortSignal.timeout(35000);
      const results = await Promise.allSettled(
        ENDPOINTS.map((endpoint) =>
          collection(
            endpoint,
            tokens.access_token,
            range.start,
            range.end,
            signal,
          ),
        ),
      );
      const { merged, warnings, succeeded } = mergeCollections(
        prior?.collections || {},
        results,
        month,
      );
      const unauthorized = results.some(
        (r) =>
          r.status === "rejected" &&
          r.reason instanceof OuraError &&
          r.reason.status === 401,
      );
      // Refresh errors are sanitized; no Oura response bodies or tokens are stored/logged.
      await client.query(
        `INSERT INTO health_months(owner_id,month,collections,warnings,last_attempt_at,last_synced_at) VALUES($1,$2,$3,$4,now(),CASE WHEN $5 THEN now() ELSE NULL END)
    ON CONFLICT(owner_id,month) DO UPDATE SET collections=EXCLUDED.collections,warnings=EXCLUDED.warnings,last_attempt_at=EXCLUDED.last_attempt_at,last_synced_at=CASE WHEN $5 THEN now() ELSE health_months.last_synced_at END`,
        [
          owner.owner_id,
          month,
          JSON.stringify(merged),
          JSON.stringify(warnings),
          succeeded === ENDPOINTS.length,
        ],
      );
      return {
        status: unauthorized
          ? ("reconnect" as const)
          : succeeded === 0
            ? ("failed" as const)
            : succeeded < ENDPOINTS.length
              ? ("partial" as const)
              : ("synced" as const),
        warnings,
      };
    });
    return result || { status: "busy" as const };
  });
}
export async function savedDashboard(owner: Owner, month: string) {
  const saved = await storage.month(owner, month);
  return {
    source: "oura" as const,
    connected: true,
    configured: true,
    days: aggregate(month, saved.collections),
    warnings: [
      ...saved.warnings,
      ...(saved.reconnect
        ? [
            "Your Oura connection needs renewing. Saved readings remain available; reconnect to resume syncing.",
          ]
        : []),
    ],
    lastAttemptAt: saved.lastAttemptAt,
    lastSyncedAt: saved.lastSyncedAt,
    reconnect: saved.reconnect,
  };
}
