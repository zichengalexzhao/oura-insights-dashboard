import { aggregate, monthRange, today } from "./data";
import { collection, OuraError } from "./oura";
import { withDatabase } from "./db";
import { lockMonth, storage, type Collections, type Owner } from "./store";
export const SYNC_VERSION = 2;
export const ENDPOINTS = [
  "daily_sleep",
  "daily_readiness",
  "daily_activity",
  "daily_stress",
  "sleep",
  "daily_spo2",
  "daily_cardiovascular_age",
  "daily_resilience",
  "vO2_max",
  "workout",
  "session",
  "enhanced_tag",
  "tag",
  "sleep_time",
  "rest_mode_period",
  "heartrate",
  "ring_configuration",
  "ring_battery_level",
  "personal_info",
] as const;
const fields: Record<string, string[]> = {
  daily_sleep: ["day", "score", "contributors"],
  daily_readiness: [
    "day",
    "score",
    "contributors",
    "temperature_deviation",
    "temperature_trend_deviation",
  ],
  daily_activity: [
    "day",
    "score",
    "steps",
    "active_calories",
    "total_calories",
    "target_calories",
    "equivalent_walking_distance",
    "target_meters",
    "meters_to_target",
    "high_activity_time",
    "medium_activity_time",
    "low_activity_time",
    "sedentary_time",
    "resting_time",
    "non_wear_time",
    "inactivity_alerts",
    "average_met_minutes",
    "contributors",
  ],
  daily_stress: ["day", "stress_high", "recovery_high", "day_summary"],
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
    "average_heart_rate",
    "average_breath",
    "bedtime_start",
    "bedtime_end",
    "efficiency",
    "latency",
    "time_in_bed",
    "restless_periods",
    "low_battery_alert",
  ],
  daily_spo2: ["day", "spo2_percentage", "breathing_disturbance_index"],
  daily_cardiovascular_age: ["day", "vascular_age", "pulse_wave_velocity"],
  daily_resilience: ["day", "level", "contributors"],
  vO2_max: ["day", "timestamp", "vo2_max"],
  workout: [
    "day",
    "activity",
    "label",
    "start_datetime",
    "end_datetime",
    "calories",
    "distance",
    "intensity",
    "source",
  ],
  session: [
    "day",
    "start_datetime",
    "end_datetime",
    "type",
    "mood",
    "average_heart_rate",
    "average_hrv",
  ],
  enhanced_tag: [
    "start_day",
    "end_day",
    "start_time",
    "end_time",
    "tag_type_code",
    "custom_name",
    "comment",
  ],
  tag: ["day", "timestamp", "text", "tags"],
  sleep_time: ["day", "optimal_bedtime", "recommendation", "status"],
  rest_mode_period: [
    "start_day",
    "end_day",
    "start_time",
    "end_time",
    "episodes",
  ],
  ring_configuration: [
    "color",
    "design",
    "firmware_version",
    "hardware_type",
    "set_up_at",
    "size",
  ],
  ring_battery_level: ["timestamp", "level", "charging", "in_charger"],
  personal_info: ["age", "weight", "height", "biological_sex"],
};
export function currentSnapshot(collections: Collections) {
  return collections._sync_meta?.[0]?.version === SYNC_VERSION;
}
export function recordDay(
  row: Collections[string][number],
): string | undefined {
  if (typeof row.day === "string") return row.day;
  if (typeof row.start_day === "string") return row.start_day;
  const timestamp = row.timestamp ?? row.start_datetime;
  if (typeof timestamp !== "string" || !Number.isFinite(Date.parse(timestamp)))
    return;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(timestamp));
}
// Keep useful summaries; reduce high-volume heart-rate samples to hourly min/mean/max.
export function summarize(
  endpoint: string,
  rows: Collections[string],
): Collections[string] {
  if (endpoint === "heartrate") {
    const hours = new Map<
      string,
      {
        timestamp: string;
        day?: string;
        minimum: number;
        maximum: number;
        sum: number;
        samples: number;
      }
    >();
    for (const row of rows) {
      if (
        typeof row.timestamp !== "string" ||
        !Number.isFinite(Date.parse(row.timestamp)) ||
        typeof row.bpm !== "number" ||
        !Number.isFinite(row.bpm)
      )
        continue;
      const timestamp = new Date(
        Math.floor(Date.parse(row.timestamp) / 3600000) * 3600000,
      ).toISOString();
      const bin = hours.get(timestamp) || {
        timestamp,
        day: recordDay(row),
        minimum: row.bpm,
        maximum: row.bpm,
        sum: 0,
        samples: 0,
      };
      bin.minimum = Math.min(bin.minimum, row.bpm);
      bin.maximum = Math.max(bin.maximum, row.bpm);
      bin.sum += row.bpm;
      bin.samples++;
      hours.set(timestamp, bin);
    }
    return [...hours.values()]
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .map(({ sum, ...bin }) => ({
        ...bin,
        average: Math.round((sum / bin.samples) * 10) / 10,
      }));
  }
  return rows.map((row) => {
    const value = { ...row };
    if (endpoint === "session") {
      for (const [source, target] of [
        ["heart_rate", "average_heart_rate"],
        ["heart_rate_variability", "average_hrv"],
      ]) {
        const samples =
          (row[source] as { items?: unknown[] } | null)?.items?.filter(
            (v): v is number => typeof v === "number" && Number.isFinite(v),
          ) || [];
        if (samples.length)
          value[target] = samples.reduce((a, b) => a + b, 0) / samples.length;
      }
    }
    return Object.fromEntries(
      (fields[endpoint] || [])
        .filter((key) => key in value)
        .map((key) => [key, value[key]]),
    );
  });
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
        result.value.filter((row) => {
          if (["ring_configuration", "personal_info"].includes(endpoint))
            return true;
          if (endpoint === "rest_mode_period")
            return (
              typeof row.start_day === "string" &&
              row.start_day < monthRange(month).end &&
              (typeof row.end_day !== "string" || row.end_day >= `${month}-01`)
            );
          return recordDay(row)?.startsWith(`${month}-`);
        }),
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
  merged._sync_meta = [{ version: SYNC_VERSION }];
  return { merged, warnings, succeeded };
}
export async function syncMonth(owner: Owner, month: string) {
  const range = monthRange(month);
  if (month > today().slice(0, 7))
    throw new Error("Future months cannot be synced.");
  const existing = await storage.month(owner, month);
  // Shared DB timestamp bounds upstream calls even across browsers/serverless workers.
  if (
    currentSnapshot(existing.collections) &&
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
        currentSnapshot(prior?.collections || {}) &&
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
    collections: Object.fromEntries(
      Object.entries(saved.collections).filter(([key]) => key !== "_sync_meta"),
    ),
    needsSync: !currentSnapshot(saved.collections),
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
