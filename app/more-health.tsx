"use client";

import { useState } from "react";
import { Heart, Activity, Moon, Leaf, BookOpen, CircleDot } from "lucide-react";
import type { Collections } from "@/lib/store";

type Row = Collections[string][number];
type Field = [string, string, string?];
const groups = [
  {
    name: "Heart & oxygen",
    icon: Heart,
    endpoints: [
      "daily_spo2",
      "daily_cardiovascular_age",
      "vO2_max",
      "heartrate",
    ],
  },
  {
    name: "Movement",
    icon: Activity,
    endpoints: ["daily_activity", "workout"],
  },
  {
    name: "Sleep details",
    icon: Moon,
    endpoints: ["sleep", "daily_sleep", "sleep_time"],
  },
  {
    name: "Recovery",
    icon: Leaf,
    endpoints: [
      "daily_readiness",
      "daily_stress",
      "daily_resilience",
      "rest_mode_period",
    ],
  },
  {
    name: "Journal",
    icon: BookOpen,
    endpoints: ["workout", "session", "enhanced_tag", "tag"],
  },
  {
    name: "Ring & profile",
    icon: CircleDot,
    endpoints: ["ring_configuration", "ring_battery_level", "personal_info"],
  },
];
const titles: Record<string, string> = {
  daily_spo2: "Blood oxygen",
  daily_cardiovascular_age: "Cardiovascular age",
  vO2_max: "Cardio capacity",
  heartrate: "Heart rate throughout the day",
  daily_activity: "Daily movement",
  workout: "Workouts",
  sleep: "Sleep periods & naps",
  daily_sleep: "Sleep contributors",
  sleep_time: "Bedtime guidance",
  daily_readiness: "Readiness contributors",
  daily_stress: "Daytime stress",
  daily_resilience: "Resilience",
  rest_mode_period: "Rest mode",
  session: "Mindfulness sessions",
  enhanced_tag: "Tags",
  tag: "Notes & legacy tags",
  ring_configuration: "Your rings",
  ring_battery_level: "Battery history",
  personal_info: "Oura profile",
};
const cards: Record<string, Field[]> = {
  daily_spo2: [
    ["spo2_percentage.average", "Average blood oxygen", "%"],
    ["breathing_disturbance_index", "Breathing disturbance index", "/ 100"],
  ],
  daily_cardiovascular_age: [
    ["vascular_age", "Cardiovascular age", "years"],
    ["pulse_wave_velocity", "Pulse wave velocity", "m/s"],
  ],
  vO2_max: [["vo2_max", "VO₂ max", "ml/kg/min"]],
  daily_activity: [
    ["active_calories", "Active energy", "kcal"],
    ["total_calories", "Total energy", "kcal"],
    ["target_calories", "Activity goal", "kcal"],
    ["equivalent_walking_distance", "Equivalent walking distance", "m"],
    ["high_activity_time", "High intensity", "seconds"],
    ["medium_activity_time", "Moderate intensity", "seconds"],
    ["low_activity_time", "Light activity", "seconds"],
    ["sedentary_time", "Inactive time", "seconds"],
    ["non_wear_time", "Time without ring", "seconds"],
    ["inactivity_alerts", "Inactivity alerts"],
  ],
  sleep: [
    ["average_breath", "Sleeping respiratory rate", "breaths/min"],
    ["average_heart_rate", "Average sleeping heart rate", "bpm"],
    ["efficiency", "Sleep efficiency", "%"],
    ["latency", "Time to fall asleep", "seconds"],
    ["time_in_bed", "Time in bed", "seconds"],
    ["restless_periods", "Restless periods"],
  ],
  daily_readiness: [
    ["temperature_deviation", "Temperature from baseline", "°C"],
    ["temperature_trend_deviation", "Temperature trend deviation", "°C"],
  ],
  daily_resilience: [["level", "Resilience level"]],
};
function get(row: Row | undefined, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (v, key) =>
        v && typeof v === "object"
          ? (v as Record<string, unknown>)[key]
          : undefined,
      row,
    );
}
function label(key: string) {
  return key.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
}
function format(value: unknown, unit?: string): string {
  if (value == null) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "—";
    if (unit === "seconds")
      return `${Math.floor(value / 3600)}h ${Math.round((value % 3600) / 60)}m`;
    return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })}${unit ? ` ${unit}` : ""}`;
  }
  if (typeof value === "string") return value.replaceAll("_", " ");
  if (Array.isArray(value)) return value.map((v) => format(v)).join(" · ");
  return Object.entries(value as Record<string, unknown>)
    .map(([k, v]) => `${label(k)}: ${format(v)}`)
    .join(" · ");
}
function dayOf(row: Row) {
  if (typeof row.day === "string") return row.day;
  if (typeof row.start_day === "string") return row.start_day;
  return typeof row.timestamp === "string"
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Los_Angeles",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(row.timestamp))
    : undefined;
}
function RecordDetails({ row }: { row: Row }) {
  return (
    <dl className="extra-record">
      {Object.entries(row)
        .filter(([k]) => k !== "day")
        .map(([k, v]) => (
          <div key={k}>
            <dt>{label(k)}</dt>
            <dd>
              {format(
                v,
                /(_duration|_time)$/.test(k) && typeof v === "number"
                  ? "seconds"
                  : undefined,
              )}
            </dd>
          </div>
        ))}
    </dl>
  );
}
export default function MoreHealth({
  collections,
  selected,
  month,
}: {
  collections: Collections;
  selected: string;
  month: string;
}) {
  const [groupIndex, setGroupIndex] = useState(0);
  const [wholeMonth, setWholeMonth] = useState(false);
  const [trend, setTrend] = useState<{ endpoint: string; field: Field } | null>(
    null,
  );
  const group = groups[groupIndex];
  const dateLabel = selected
    ? new Date(`${selected}T12:00:00`).toLocaleDateString(undefined, {
        month: "long",
        day: "numeric",
      })
    : "Selected day";
  const selectRows = (endpoint: string) =>
    (collections[endpoint] || []).filter(
      (row) =>
        wholeMonth ||
        ["ring_configuration", "personal_info"].includes(endpoint) ||
        dayOf(row) === selected ||
        (endpoint === "rest_mode_period" &&
          typeof row.start_day === "string" &&
          row.start_day <= selected &&
          (typeof row.end_day !== "string" || row.end_day >= selected)),
    );
  const heartRows = selectRows("heartrate");
  const sampleCount = heartRows.reduce(
    (sum, r) => sum + (typeof r.samples === "number" ? r.samples : 0),
    0,
  );
  const trendRows = trend
    ? (collections[trend.endpoint] || [])
        .filter(
          (r) =>
            typeof get(r, trend.field[0]) === "number" &&
            (trend.endpoint !== "sleep" || r.type === "long_sleep"),
        )
        .sort((a, b) => String(a.day).localeCompare(String(b.day)))
    : [];
  const values = trendRows.map((r) => get(r, trend!.field[0]) as number);
  const min = Math.min(...values),
    max = Math.max(...values);
  return (
    <section
      id="more-data"
      className="more-health"
      aria-labelledby="more-health-title"
    >
      <div className="extra-heading">
        <div>
          <p className="eyebrow">A MORE COMPLETE PICTURE</p>
          <h2 id="more-health-title">Beyond the scores</h2>
          <p>Explore the measurements and moments behind your month.</p>
        </div>
        <label className="extra-toggle">
          <input
            type="checkbox"
            checked={wholeMonth}
            onChange={(e) => setWholeMonth(e.target.checked)}
          />{" "}
          Whole month
        </label>
      </div>
      <div className="extra-tabs" role="tablist" aria-label="More Oura data">
        {groups.map((g, i) => (
          <button
            type="button"
            role="tab"
            id={`extra-tab-${i}`}
            aria-controls="extra-panel"
            aria-selected={i === groupIndex}
            key={g.name}
            onClick={() => {
              setGroupIndex(i);
              setTrend(null);
            }}
          >
            <g.icon size={16} />
            {g.name}
          </button>
        ))}
      </div>
      <div
        id="extra-panel"
        role="tabpanel"
        aria-labelledby={`extra-tab-${groupIndex}`}
      >
        <p className="extra-period">
          {wholeMonth ? `All records in ${month}` : dateLabel}{" "}
          <span>· Missing readings stay empty</span>
        </p>
        <div className="extra-cards">
          {group.endpoints.flatMap((endpoint) =>
            (cards[endpoint] || []).map((field) => {
              const rows = selectRows(endpoint);
              const row =
                endpoint === "sleep"
                  ? rows
                      .filter((r) => r.type === "long_sleep")
                      .sort(
                        (a, b) =>
                          Number(b.total_sleep_duration || 0) -
                          Number(a.total_sleep_duration || 0),
                      )[0]
                  : rows.at(-1);
              const value = get(row, field[0]);
              return (
                <button
                  type="button"
                  className="extra-card"
                  key={`${endpoint}-${field[0]}`}
                  onClick={() => setTrend({ endpoint, field })}
                >
                  <span>{field[1]}</span>
                  <strong>{format(value, field[2])}</strong>
                  <small>
                    {wholeMonth && row?.day
                      ? `Latest · ${row.day}`
                      : "Selected day"}{" "}
                    · View month ↗
                  </small>
                </button>
              );
            }),
          )}
        </div>
        {trend && (
          <div className="extra-trend">
            <div>
              <h3>
                {trend.field[1]} · {month}
              </h3>
              <button type="button" onClick={() => setTrend(null)}>
                Close trend
              </button>
            </div>
            {values.length ? (
              <>
                <svg
                  viewBox="0 0 700 130"
                  role="img"
                  aria-label={`${trend.field[1]} across ${values.length} recorded days`}
                >
                  <polyline
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    points={values
                      .map(
                        (v, i) =>
                          `${20 + (i / Math.max(values.length - 1, 1)) * 660},${110 - ((v - min) / Math.max(max - min, 1)) * 85}`,
                      )
                      .join(" ")}
                  />
                  {values.map((v, i) => (
                    <circle
                      key={i}
                      cx={20 + (i / Math.max(values.length - 1, 1)) * 660}
                      cy={110 - ((v - min) / Math.max(max - min, 1)) * 85}
                      r="3"
                    >
                      <title>
                        {trendRows[i].day}: {format(v, trend.field[2])}
                      </title>
                    </circle>
                  ))}
                </svg>
                <p>
                  {format(min, trend.field[2])} – {format(max, trend.field[2])}{" "}
                  · {values.length} records · Gaps between readings are
                  connected
                </p>
              </>
            ) : (
              <p>
                No numeric readings for this metric this month. Text values are
                shown in the records below.
              </p>
            )}
          </div>
        )}
        {groupIndex === 0 && (
          <section className="extra-heart">
            <h3>
              Heart rate throughout {wholeMonth ? "the month" : "the day"}
            </h3>
            {heartRows.length ? (
              <>
                <div className="extra-heart-stats">
                  <strong>
                    {Math.round(
                      heartRows.reduce(
                        (sum, r) => sum + Number(r.average) * Number(r.samples),
                        0,
                      ) / sampleCount,
                    )}{" "}
                    <small>bpm sample average</small>
                  </strong>
                  <span>
                    {Math.min(...heartRows.map((r) => Number(r.minimum)))}–
                    {Math.max(...heartRows.map((r) => Number(r.maximum)))} bpm
                    range · {sampleCount.toLocaleString()} samples
                  </span>
                </div>
                <div
                  className="extra-heart-bars"
                  role="img"
                  aria-label="Hourly heart rate averages; select a bar to read its time and range"
                >
                  {heartRows.map((r, i) => (
                    <div
                      key={i}
                      tabIndex={0}
                      style={{
                        height: `${Math.min((Number(r.average) / 180) * 100, 100)}%`,
                      }}
                      title={`${r.timestamp}: ${r.average} bpm average (${r.minimum}–${r.maximum})`}
                    >
                      <span>
                        {String(r.timestamp)} · {String(r.average)} bpm
                      </span>
                    </div>
                  ))}
                </div>
                <p>
                  Hourly averages in chronological order. Range uses recorded
                  samples; gaps have no readings.
                </p>
              </>
            ) : (
              <p>No heart-rate samples for this period.</p>
            )}
          </section>
        )}
        <div className="extra-collections">
          {group.endpoints
            .filter((e) => e !== "heartrate")
            .map((endpoint) => {
              const rows = selectRows(endpoint);
              const available = Object.hasOwn(collections, endpoint);
              return (
                <details
                  className="extra-collection"
                  key={endpoint}
                  open={[
                    "workout",
                    "session",
                    "enhanced_tag",
                    "tag",
                    "ring_configuration",
                    "personal_info",
                  ].includes(endpoint)}
                >
                  <summary>
                    <span>{titles[endpoint]}</span>
                    <small>
                      {rows.length} {rows.length === 1 ? "record" : "records"}
                    </small>
                  </summary>
                  {!rows.length ? (
                    <p>
                      {available
                        ? "No Oura records for this period."
                        : "Not imported yet or unavailable from Oura. See dashboard sync messages."}
                    </p>
                  ) : (
                    <div className="extra-records">
                      {rows.map((r, i) => (
                        <article key={i}>
                          <h4>
                            {String(
                              r.day ||
                                r.start_day ||
                                r.timestamp ||
                                (endpoint === "personal_info"
                                  ? "Account details"
                                  : `Record ${i + 1}`),
                            )}
                          </h4>
                          <RecordDetails row={r} />
                        </article>
                      ))}
                    </div>
                  )}
                </details>
              );
            })}
        </div>
        <p className="extra-note">
          Readings come from Oura. Feature availability depends on your ring,
          app settings, and recorded history. Heart-rate samples are saved as
          hourly summaries; sleep and session sample arrays are summarized.
        </p>
      </div>
    </section>
  );
}
