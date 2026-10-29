export type Day = {
  day: string;
  sleepScore: number | null;
  readinessScore: number | null;
  activityScore: number | null;
  sleepSeconds: number | null;
  deepSleepSeconds: number | null;
  remSleepSeconds: number | null;
  lightSleepSeconds: number | null;
  awakeSeconds: number | null;
  hrv: number | null;
  restingHeartRate: number | null;
  steps: number | null;
  stressSeconds: number | null;
  restoredSeconds: number | null;
};
export type Dashboard = {
  source: "demo" | "oura";
  connected: boolean;
  configured: boolean;
  days: Day[];
  warnings: string[];
};
export function emptyDay(day: string): Day {
  return {
    day,
    sleepScore: null,
    readinessScore: null,
    activityScore: null,
    sleepSeconds: null,
    deepSleepSeconds: null,
    remSleepSeconds: null,
    lightSleepSeconds: null,
    awakeSeconds: null,
    hrv: null,
    restingHeartRate: null,
    steps: null,
    stressSeconds: null,
    restoredSeconds: null,
  };
}
export function monthRange(month: string) {
  if (
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
    Number(month.slice(0, 4)) < 2000 ||
    Number(month.slice(0, 4)) > 2100
  )
    throw new Error("Choose a valid month between 2000 and 2100.");
  const [year, m] = month.split("-").map(Number);
  return {
    start: `${month}-01`,
    end: new Date(Date.UTC(year, m, 1)).toISOString().slice(0, 10),
    length: new Date(Date.UTC(year, m, 0)).getUTCDate(),
  };
}
export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function demoDays(month: string): Day[] {
  const { length } = monthRange(month);
  return Array.from({ length }, (_, i) => {
    const day = `${month}-${String(i + 1).padStart(2, "0")}`;
    const d = emptyDay(day);
    if (day > today()) return d;
    const wave = Math.sin((i + Number(month.slice(5))) * 1.7);
    const sleep = Math.round(26900 + wave * 2700);
    return {
      ...d,
      sleepScore: Math.round(83 + wave * 10),
      readinessScore: Math.round(85 + Math.sin(i * 0.8) * 9),
      activityScore: Math.round(80 + Math.cos(i * 1.1) * 12),
      sleepSeconds: sleep,
      deepSleepSeconds: Math.round(sleep * 0.18),
      remSleepSeconds: Math.round(sleep * 0.24),
      lightSleepSeconds: Math.round(sleep * 0.58),
      awakeSeconds: Math.round(1400 + wave * 600),
      hrv: Math.round(48 + wave * 12),
      restingHeartRate: Math.round(55 - wave * 4),
      steps: Math.round(7900 + wave * 3300),
      stressSeconds: Math.round(6600 + wave * 3000),
      restoredSeconds: Math.round(2400 - wave * 1200),
    };
  });
}
type RecordRow = { day?: string; [key: string]: unknown };
const number = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
export function aggregate(
  month: string,
  collections: Record<string, RecordRow[]>,
): Day[] {
  const { length } = monthRange(month);
  const days = Array.from({ length }, (_, i) =>
    emptyDay(`${month}-${String(i + 1).padStart(2, "0")}`),
  );
  const byDay = new Map(days.map((d) => [d.day, d]));
  for (const [collection, rows] of Object.entries(collections)) {
    const selected = new Map<string, RecordRow>();
    for (const row of rows) {
      if (!row.day || !byDay.has(row.day)) continue;
      // Use the main overnight sleep, rather than adding naps or averaging records without weights.
      if (collection === "sleep") {
        if (row.type !== "long_sleep") continue;
        const previous = selected.get(row.day);
        if (
          previous &&
          (number(previous.total_sleep_duration) ?? 0) >=
            (number(row.total_sleep_duration) ?? 0)
        )
          continue;
      }
      selected.set(row.day, row);
    }
    for (const [day, row] of selected) {
      const d = byDay.get(day)!;
      if (collection === "daily_sleep") d.sleepScore = number(row.score);
      if (collection === "daily_readiness")
        d.readinessScore = number(row.score);
      if (collection === "daily_activity") {
        d.activityScore = number(row.score);
        d.steps = number(row.steps);
      }
      if (collection === "daily_stress") {
        d.stressSeconds = number(row.stress_high);
        d.restoredSeconds = number(row.recovery_high);
      }
      if (collection === "sleep")
        Object.assign(d, {
          sleepSeconds: number(row.total_sleep_duration),
          deepSleepSeconds: number(row.deep_sleep_duration),
          remSleepSeconds: number(row.rem_sleep_duration),
          lightSleepSeconds: number(row.light_sleep_duration),
          awakeSeconds: number(row.awake_time),
          hrv: number(row.average_hrv),
          restingHeartRate: number(row.lowest_heart_rate),
        });
    }
  }
  return days;
}
