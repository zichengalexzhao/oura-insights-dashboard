"use client";

import MoreHealth from "./more-health";
import type { Collections } from "@/lib/store";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Heart,
  LayoutGrid,
  Leaf,
  LoaderCircle,
  LogOut,
  Moon,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  UserRound,
  X,
} from "lucide-react";

type Day = {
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
type Dashboard = {
  source: "demo" | "oura";
  connected: boolean;
  configured: boolean;
  days: Day[];
  warnings: string[];
  lastSyncedAt?: string | null;
  lastAttemptAt?: string | null;
  reconnect?: boolean;
  callbackUrl?: string;
  collections?: Collections;
  needsSync?: boolean;
};
type Metric =
  "sleepScore" | "readinessScore" | "activityScore" | "stressSeconds";
const metricNames: Record<Metric, string> = {
  sleepScore: "Sleep score",
  readinessScore: "Readiness score",
  activityScore: "Activity score",
  stressSeconds: "Daytime stress",
};
const tabs = [
  { name: "Overview", icon: LayoutGrid },
  { name: "Sleep", icon: Moon },
  { name: "Stress", icon: Leaf },
  { name: "Activity", icon: Activity },
];
const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const parseDay = (day: string) => new Date(`${day}T12:00:00`);
const duration = (value: number | null | undefined) =>
  value == null
    ? "—"
    : `${Math.floor(Math.round(value / 60) / 60)}h ${Math.round(value / 60) % 60}m`;
const hasReading = (day: Day) =>
  Object.entries(day).some(([key, value]) => key !== "day" && value !== null);
const num = (value: number | null | undefined) =>
  value == null ? "—" : Math.round(value).toLocaleString();
const quality = (score: number | null | undefined) =>
  score == null
    ? "No data"
    : score >= 85
      ? "Optimal"
      : score >= 70
        ? "Good"
        : score >= 60
          ? "Fair"
          : "Pay attention";
const shade = (score: number | null | undefined) =>
  score == null
    ? "empty"
    : score >= 85
      ? "optimal"
      : score >= 70
        ? "good"
        : score >= 60
          ? "fair"
          : "low";

export default function DashboardPage() {
  const [month, setMonth] = useState(() => localDay(new Date()).slice(0, 7));
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState("");
  const [active, setActive] = useState("Overview");
  const [metric, setMetric] = useState<Metric>("sleepScore");
  const [range, setRange] = useState("month");
  const [settings, setSettings] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const today = localDay(new Date());
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/dashboard?month=${month}`, {
          signal,
          cache: "no-store",
        });
        let body = await response.json();
        if (!response.ok)
          throw new Error(
            body.error || "We could not load your Oura data. Please try again.",
          );
        if (
          body.connected &&
          (!body.lastAttemptAt || body.needsSync) &&
          month <= localDay(new Date()).slice(0, 7)
        ) {
          const sync = await fetch("/api/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ month }),
            signal,
          });
          if (!sync.ok)
            setNotice(
              "Your first sync could not finish. Saved readings remain available. Use Refresh to retry.",
            );
          const saved = await fetch(`/api/dashboard?month=${month}`, {
            signal,
            cache: "no-store",
          });
          if (!saved.ok)
            throw new Error(
              "Saved readings could not be loaded. Please try again.",
            );
          body = await saved.json();
        }
        setData(body);
        setSelected((old) =>
          body.days.some((d: Day) => d.day === old && hasReading(d))
            ? old
            : body.days.filter(hasReading).at(-1)?.day || "",
        );
      } catch (e) {
        if (e instanceof Error && e.name !== "AbortError") setError(e.message);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [month],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get(
      "connection",
    );
    if (status === "setup") setSettings(true);
    else if (status === "error")
      setNotice("Oura could not be connected. Check your setup and try again.");
    else if (status === "success")
      setNotice(
        "Your Oura Ring is connected. Welcome to your personal rhythm.",
      );
    if (status) window.history.replaceState({}, "", window.location.pathname);
  }, []);
  useEffect(() => {
    if (!settings) return;
    const listener = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettings(false);
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [settings]);
  const day = data?.days.find((d) => d.day === selected);
  const currentMonth = month === today.slice(0, 7);
  const monthDate = parseDay(`${month}-01`);
  const monthLabel = monthDate.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  const chartDays = useMemo(() => {
    const days = (data?.days || []).filter(
      (d) => d.day <= localDay(new Date()),
    );
    return range === "week"
      ? days.filter((d) => !selected || d.day <= selected).slice(-7)
      : days;
  }, [data, range, selected]);
  const values = chartDays.map((d) => d[metric]);
  const valid = values.filter((v): v is number => v !== null);
  const average = valid.length
    ? valid.reduce((a, b) => a + b, 0) / valid.length
    : null;
  const chartMax =
    metric === "stressSeconds" ? Math.max(14400, ...valid) * 1.15 : 100;
  const point = (i: number, value: number) =>
    `${48 + i * (680 / Math.max(1, chartDays.length - 1))},${174 - (value / chartMax) * 140}`;
  const segments: string[] = [];
  let segment = "";
  values.forEach((v, i) => {
    if (v === null) {
      if (segment) segments.push(segment);
      segment = "";
    } else segment += `${segment ? " L" : "M"}${point(i, v)}`;
  });
  if (segment) segments.push(segment);
  const visibleMetric: Metric =
    active === "Stress"
      ? "stressSeconds"
      : active === "Activity"
        ? "activityScore"
        : "sleepScore";
  const calendarMetric: Metric =
    active === "Overview" ? "readinessScore" : visibleMetric;
  const moveMonth = (delta: number) => {
    const date = new Date(monthDate);
    date.setMonth(date.getMonth() + delta);
    setMonth(localDay(date).slice(0, 7));
    setHover(null);
  };
  const changeTab = (name: string) => {
    setActive(name);
    setMetric(
      name === "Stress"
        ? "stressSeconds"
        : name === "Activity"
          ? "activityScore"
          : "sleepScore",
    );
    setHover(null);
  };
  function exportCsv() {
    if (!data) return;
    const keys: (keyof Day)[] = [
      "day",
      "sleepScore",
      "readinessScore",
      "activityScore",
      "sleepSeconds",
      "deepSleepSeconds",
      "remSleepSeconds",
      "lightSleepSeconds",
      "awakeSeconds",
      "hrv",
      "restingHeartRate",
      "steps",
      "stressSeconds",
      "restoredSeconds",
    ];
    const content = [
      keys.join(","),
      ...data.days.map((d) => keys.map((k) => d[k] ?? "").join(",")),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `health-${data.source}-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function refresh() {
    if (!data?.connected) {
      void load();
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month }),
      });
      const result = await response.json();
      setNotice(
        !response.ok
          ? result.error ||
              "Sync could not finish. Your saved readings are still available."
          : result.status === "recent"
            ? "Already refreshed within the last 15 minutes. Showing your saved data."
            : result.status === "busy"
              ? "A sync is already running. Refresh again shortly."
              : result.status === "partial"
                ? "Some measurements could not be refreshed. Previously saved readings were retained."
                : "Your Oura measurements have been updated.",
      );
      await load();
    } catch {
      setNotice(
        "Sync could not finish. Your saved readings are still available.",
      );
      setLoading(false);
    }
  }
  async function disconnect() {
    const response = await fetch("/api/oura/disconnect", { method: "POST" });
    if (response.ok) {
      setSettings(false);
      void load();
    } else setNotice("Could not disconnect. Please try again.");
  }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a href="/" className="brand">
          <span className="brand-symbol">
            <Heart size={21} />
          </span>
          Oura Insights<span className="brand-dot">.</span>
        </a>
        <div className="sidebar-label">YOUR PERSONAL SPACE</div>
        <nav aria-label="Main navigation">
          {tabs.map(({ name, icon: Icon }) => (
            <button
              key={name}
              onClick={() => changeTab(name)}
              className={active === name ? "nav-item active" : "nav-item"}
            >
              <Icon size={19} />
              {name}
              {active === name && <span className="nav-dot" />}
            </button>
          ))}
          {data?.connected && (
            <button
              className="nav-item"
              onClick={() =>
                document
                  .getElementById("more-data")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              <Heart size={18} />
              More Oura data
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="ring-card">
            <div className="ring-art" />
            <div>
              <strong>Your daily companion</strong>
              <p>A clearer picture, one day at a time.</p>
            </div>
            <button onClick={() => setSettings(true)}>
              {data?.connected ? "Manage connection" : "Connect your Oura"}
              <ArrowUpRight size={15} />
            </button>
          </div>
          <button
            className="nav-item settings-button"
            onClick={() => setSettings(true)}
          >
            <Settings2 size={18} />
            Settings & connection
          </button>
          <div className="profile">
            <div className="avatar">
              <UserRound size={16} aria-hidden="true" />
            </div>
            <div>
              <strong>My health journal</strong>
              <span>
                <ShieldCheck size={11} /> Personal workspace
              </span>
            </div>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="breadcrumb">
            My health <span>/</span> <strong>{active}</strong>
          </div>
          <div className="topbar-right">
            <span className={`status ${data?.connected ? "live" : ""}`}>
              <span />
              {data?.connected ? "Oura connected" : "Preview workspace"}
            </span>
            <button
              aria-label="Connection help"
              className="icon-button"
              onClick={() => setSettings(true)}
            >
              <CircleHelp size={18} />
            </button>
            <div className="top-avatar">
              <UserRound size={16} aria-hidden="true" />
            </div>
          </div>
        </header>
        <div className="content">
          <div className="page-intro">
            <div>
              <div className="eyebrow">
                <Sun size={14} /> YOUR HEALTH, IN PERSPECTIVE
              </div>
              <h1>
                {active === "Overview"
                  ? "A little more in tune."
                  : active === "Sleep"
                    ? "Make room for rest."
                    : active === "Stress"
                      ? "Find your balance."
                      : "Move to your own rhythm."}
              </h1>
              <p>
                {active === "Overview"
                  ? "Small signals. A bigger picture of you."
                  : active === "Sleep"
                    ? "Explore the nights behind your days."
                    : active === "Stress"
                      ? "A closer look at daytime stress and restoration."
                      : "See how everyday movement adds up."}
              </p>
            </div>
            <div className="intro-actions">
              <button
                className="button subtle"
                onClick={exportCsv}
                disabled={!data || loading || !!error}
              >
                <ArrowDownToLine size={15} />
                Export data
              </button>
              <button
                className="button primary"
                onClick={() =>
                  data?.configured
                    ? window.location.assign("/api/oura/connect")
                    : setSettings(true)
                }
              >
                {data?.connected ? (
                  <Check size={15} />
                ) : (
                  <span className="mini-ring" />
                )}
                {data?.connected ? "Reconnect Oura" : "Connect Oura"}
              </button>
            </div>
          </div>
          {notice && (
            <div className="notice" role="status">
              {notice}
              <button
                aria-label="Dismiss notification"
                onClick={() => setNotice("")}
              >
                <X size={15} />
              </button>
            </div>
          )}
          {!data?.connected && (
            <div className="demo-banner">
              <div className="demo-icon">
                <Sparkles size={18} />
              </div>
              <div>
                <strong>A glimpse of what’s possible</strong>
                <p>
                  You’re exploring sample data. Connect your Oura Ring to make
                  this space yours.
                </p>
              </div>
              <button onClick={() => setSettings(true)}>
                Let’s connect <ArrowUpRight size={15} />
              </button>
            </div>
          )}
          <div className="section-toolbar">
            <div className="view-label">
              <span className="tiny-square" />
              {active === "Overview"
                ? "Your daily snapshot"
                : `${active} at a glance`}
              <span className="date-label">
                {day
                  ? parseDay(day.day).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : monthLabel}
              </span>
            </div>
            <div className="month-control">
              <button aria-label="Previous month" onClick={() => moveMonth(-1)}>
                <ChevronLeft size={16} />
              </button>
              <span>{monthLabel}</span>
              <button
                aria-label="Next month"
                onClick={() => moveMonth(1)}
                disabled={currentMonth}
              >
                <ChevronRight size={16} />
              </button>
              <button
                className="refresh"
                onClick={refresh}
                aria-label="Refresh data"
                disabled={loading}
              >
                <RefreshCw size={14} className={loading ? "spinning" : ""} />
              </button>
            </div>
          </div>
          {error ? (
            <div className="error-state" role="alert">
              <strong>Your data couldn’t be loaded</strong>
              <p>{error}</p>
              <button className="button primary" onClick={() => load()}>
                Try again
              </button>
            </div>
          ) : (
            <div
              className={loading ? "data-area is-loading" : "data-area"}
              aria-busy={loading}
            >
              <section className="metrics" aria-label="Selected day metrics">
                {[
                  {
                    label: "Sleep",
                    icon: Moon,
                    value: day?.sleepScore,
                    detail: duration(day?.sleepSeconds) + " total sleep",
                    color: "purple",
                    key: "Sleep",
                  },
                  {
                    label: "Readiness",
                    icon: Sun,
                    value: day?.readinessScore,
                    detail: `${num(day?.hrv)} ms average HRV`,
                    color: "green",
                    key: "Overview",
                  },
                  {
                    label: "Activity",
                    icon: Activity,
                    value: day?.activityScore,
                    detail: `${num(day?.steps)} steps`,
                    color: "orange",
                    key: "Activity",
                  },
                  {
                    label: "Daytime stress",
                    icon: Leaf,
                    value: day?.stressSeconds,
                    detail: `${duration(day?.restoredSeconds)} restored`,
                    color: "rose",
                    key: "Stress",
                  },
                ].map(({ label, icon: Icon, value, detail, color, key }) => (
                  <button
                    className={`metric-card ${color}`}
                    key={label}
                    onClick={() => changeTab(key)}
                  >
                    <div className="metric-top">
                      <span className="metric-icon">
                        <Icon size={17} />
                      </span>
                      <span>{label}</span>
                      <ArrowUpRight className="metric-arrow" size={15} />
                    </div>
                    <div className="metric-value">
                      {label === "Daytime stress" ? (
                        <span className="time-value">{duration(value)}</span>
                      ) : (
                        <>
                          {num(value)}
                          <span>/ 100</span>
                        </>
                      )}
                    </div>
                    <div className="metric-bottom">
                      <span className="metric-quality">
                        {label === "Daytime stress"
                          ? "Time in stress"
                          : quality(value)}
                      </span>
                      <span>{detail}</span>
                    </div>
                  </button>
                ))}
              </section>
              <div className="dashboard-grid">
                <section className="panel trends">
                  <div className="panel-heading">
                    <div>
                      <h2>Your rhythm over time</h2>
                      <p>A little context for your everyday numbers.</p>
                    </div>
                    <div className="segmented" aria-label="Chart time range">
                      <button
                        className={range === "week" ? "selected" : ""}
                        onClick={() => {
                          setRange("week");
                          setHover(null);
                        }}
                      >
                        Week
                      </button>
                      <button
                        className={range === "month" ? "selected" : ""}
                        onClick={() => {
                          setRange("month");
                          setHover(null);
                        }}
                      >
                        Month
                      </button>
                    </div>
                  </div>
                  <div className="chart-toolbar">
                    <select
                      aria-label="Chart metric"
                      value={metric}
                      onChange={(e) => {
                        setMetric(e.target.value as Metric);
                        setHover(null);
                      }}
                    >
                      {Object.entries(metricNames).map(([key, label]) => (
                        <option value={key} key={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <span>
                      <b>
                        {metric === "stressSeconds"
                          ? duration(average)
                          : num(average)}
                      </b>{" "}
                      average
                    </span>
                  </div>
                  <div className="chart-wrap">
                    {valid.length ? (
                      <>
                        <svg
                          className="trend-chart"
                          viewBox="0 0 760 218"
                          role="img"
                          aria-label={`${metricNames[metric]} trend for ${monthLabel}`}
                        >
                          <defs>
                            <linearGradient
                              id="area"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="0%"
                                stopColor="#6d8b71"
                                stopOpacity=".17"
                              />
                              <stop
                                offset="100%"
                                stopColor="#6d8b71"
                                stopOpacity="0"
                              />
                            </linearGradient>
                          </defs>
                          {[0, 1, 2, 3].map((i) => {
                            const value = chartMax * (1 - i / 3);
                            const y = 34 + i * (140 / 3);
                            return (
                              <g key={i}>
                                <line
                                  x1="48"
                                  x2="728"
                                  y1={y}
                                  y2={y}
                                  stroke="#eeefea"
                                  strokeDasharray="3 5"
                                />
                                <text
                                  x="32"
                                  y={y + 4}
                                  textAnchor="end"
                                  className="chart-axis"
                                >
                                  {metric === "stressSeconds"
                                    ? `${Math.round(value / 3600)}h`
                                    : Math.round(value)}
                                </text>
                              </g>
                            );
                          })}
                          {segments.map((path, i) => (
                            <g key={i}>
                              <path
                                d={`${path} L${path.split(" L").at(-1)?.split(",")[0]?.replace("M", "")},174 L${path.slice(1).split(",")[0]},174 Z`}
                                fill="url(#area)"
                              />
                              <path
                                d={path}
                                stroke="#496c55"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                fill="none"
                              />
                            </g>
                          ))}
                          {chartDays.map((d, i) =>
                            d[metric] !== null ? (
                              <g key={d.day}>
                                <circle
                                  cx={
                                    48 +
                                    i *
                                      (680 / Math.max(1, chartDays.length - 1))
                                  }
                                  cy={174 - (d[metric]! / chartMax) * 140}
                                  r={hover === i ? 5 : 3}
                                  fill={hover === i ? "#234c3a" : "#fafbf7"}
                                  stroke="#496c55"
                                  strokeWidth="1.5"
                                />
                                <rect
                                  x={
                                    35 +
                                    i *
                                      (680 / Math.max(1, chartDays.length - 1))
                                  }
                                  y="20"
                                  width={Math.max(22, 680 / chartDays.length)}
                                  height="165"
                                  fill="transparent"
                                  onMouseEnter={() => setHover(i)}
                                  onMouseLeave={() => setHover(null)}
                                  onClick={() => setSelected(d.day)}
                                />
                                {(i === 0 ||
                                  i === chartDays.length - 1 ||
                                  i %
                                    Math.max(
                                      1,
                                      Math.floor(chartDays.length / 5),
                                    ) ===
                                    0) && (
                                  <text
                                    x={
                                      48 +
                                      i *
                                        (680 /
                                          Math.max(1, chartDays.length - 1))
                                    }
                                    y="204"
                                    textAnchor="middle"
                                    className="chart-axis"
                                  >
                                    {parseDay(d.day).toLocaleDateString(
                                      "en-US",
                                      { month: "short", day: "numeric" },
                                    )}
                                  </text>
                                )}
                              </g>
                            ) : null,
                          )}
                        </svg>
                        {hover !== null && chartDays[hover] && (
                          <div className="chart-tooltip">
                            {parseDay(chartDays[hover].day).toLocaleDateString(
                              "en-US",
                              { month: "short", day: "numeric" },
                            )}{" "}
                            ·{" "}
                            {metric === "stressSeconds"
                              ? duration(chartDays[hover][metric])
                              : num(chartDays[hover][metric])}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="empty-chart">
                        {loading ? (
                          <LoaderCircle className="spinning" />
                        ) : (
                          <Moon />
                        )}
                        <span>
                          {loading
                            ? "Finding your rhythm…"
                            : "No readings for this period yet."}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="chart-caption">
                    <span className="chart-key" />
                    {metricNames[metric]}
                    <span className="caption-right">
                      {data?.source === "demo"
                        ? "Illustrative sample data"
                        : "From your Oura Ring"}
                    </span>
                  </div>
                </section>
                <section className="panel calendar-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>A month in balance</h2>
                      <p>
                        {calendarMetric === "stressSeconds"
                          ? "Explore daily stress duration"
                          : `${metricNames[calendarMetric]} by day`}
                      </p>
                    </div>
                    <span className="month-abbr">
                      {monthDate
                        .toLocaleDateString("en-US", { month: "short" })
                        .toUpperCase()}
                    </span>
                  </div>
                  <div className="calendar">
                    <div className="calendar-weekdays">
                      {["M", "T", "W", "T", "F", "S", "S"].map((v, i) => (
                        <span key={i}>{v}</span>
                      ))}
                    </div>
                    <div className="calendar-days">
                      {Array.from(
                        { length: (monthDate.getDay() + 6) % 7 },
                        (_, i) => (
                          <span key={`blank-${i}`} />
                        ),
                      )}
                      {Array.from(
                        {
                          length: new Date(
                            monthDate.getFullYear(),
                            monthDate.getMonth() + 1,
                            0,
                          ).getDate(),
                        },
                        (_, i) => {
                          const date = `${month}-${String(i + 1).padStart(2, "0")}`;
                          const reading = data?.days.find(
                            (d) => d.day === date,
                          );
                          const score = reading?.[calendarMetric];
                          const tone =
                            calendarMetric === "stressSeconds"
                              ? score == null
                                ? "empty"
                                : "stress-day"
                              : shade(score);
                          return (
                            <button
                              key={date}
                              disabled={date > today || !reading}
                              className={`calendar-day ${tone} ${selected === date ? "chosen" : ""} ${date === today ? "today" : ""}`}
                              onClick={() => setSelected(date)}
                              title={`${date}: ${metricNames[calendarMetric]} ${calendarMetric === "stressSeconds" ? duration(score) : num(score)}`}
                              aria-label={`${date}, ${metricNames[calendarMetric]} ${calendarMetric === "stressSeconds" ? duration(score) : num(score)}`}
                              aria-pressed={selected === date}
                            >
                              {i + 1}
                            </button>
                          );
                        },
                      )}
                    </div>
                  </div>
                  <div className="calendar-legend">
                    {calendarMetric === "stressSeconds" ? (
                      <span>
                        <i className="good" />
                        Stress data available
                      </span>
                    ) : (
                      <>
                        <span>
                          <i className="fair" />
                          Fair
                        </span>
                        <span>
                          <i className="good" />
                          Good
                        </span>
                        <span>
                          <i className="optimal" />
                          Optimal
                        </span>
                      </>
                    )}
                    <span>
                      <i className="empty" />
                      No data
                    </span>
                  </div>
                </section>
                <section className="panel sleep-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>The shape of your sleep</h2>
                      <p>
                        {day
                          ? parseDay(day.day).toLocaleDateString("en-US", {
                              weekday: "long",
                              month: "long",
                              day: "numeric",
                            })
                          : "Select a day to explore your sleep."}
                      </p>
                    </div>
                    <Moon size={18} className="muted" />
                  </div>
                  <div className="sleep-summary">
                    <div>
                      <strong>{duration(day?.sleepSeconds)}</strong>
                      <span>Total sleep</span>
                    </div>
                    <span className="sleep-note">
                      Every stage tells part of the story.
                    </span>
                  </div>
                  <div
                    className="sleep-bar"
                    aria-label="Sleep stage proportions"
                  >
                    {[
                      { key: "deepSleepSeconds", color: "deep" },
                      { key: "remSleepSeconds", color: "rem" },
                      { key: "lightSleepSeconds", color: "light" },
                      { key: "awakeSeconds", color: "awake" },
                    ].map(({ key, color }) => {
                      const total =
                        (day?.deepSleepSeconds || 0) +
                        (day?.remSleepSeconds || 0) +
                        (day?.lightSleepSeconds || 0) +
                        (day?.awakeSeconds || 0);
                      const value = day?.[key as keyof Day];
                      return typeof value === "number" && total > 0 ? (
                        <span
                          className={color}
                          key={key}
                          style={{ width: `${(value / total) * 100}%` }}
                        />
                      ) : null;
                    })}
                  </div>
                  <div className="sleep-legend">
                    {[
                      { label: "Deep", key: "deepSleepSeconds", color: "deep" },
                      { label: "REM", key: "remSleepSeconds", color: "rem" },
                      {
                        label: "Light",
                        key: "lightSleepSeconds",
                        color: "light",
                      },
                      { label: "Awake", key: "awakeSeconds", color: "awake" },
                    ].map(({ label, key, color }) => (
                      <div key={key}>
                        <span>
                          <i className={color} />
                          {label}
                        </span>
                        <strong>
                          {duration(
                            day?.[key as keyof Day] as number | undefined,
                          )}
                        </strong>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="panel body-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Listen to your body</h2>
                      <p>Signals from your selected day.</p>
                    </div>
                    <Heart size={18} className="muted" />
                  </div>
                  <div className="body-readings">
                    <div>
                      <span className="body-icon">
                        <Heart size={17} />
                      </span>
                      <span>
                        Resting heart rate<small>Lowest during sleep</small>
                      </span>
                      <strong>
                        {num(day?.restingHeartRate)}
                        <small>bpm</small>
                      </strong>
                    </div>
                    <div>
                      <span className="body-icon">
                        <Activity size={17} />
                      </span>
                      <span>
                        Heart rate variability
                        <small>Average during sleep</small>
                      </span>
                      <strong>
                        {num(day?.hrv)}
                        <small>ms</small>
                      </strong>
                    </div>
                    <div>
                      <span className="body-icon">
                        <Leaf size={17} />
                      </span>
                      <span>
                        Restorative time<small>Daytime restoration</small>
                      </span>
                      <strong className="restored-value">
                        {duration(day?.restoredSeconds)}
                      </strong>
                    </div>
                  </div>
                </section>
              </div>
              {!loading && !data?.days.some(hasReading) && (
                <p className="empty-period">
                  No Oura readings in {monthLabel}. Try another month or sync
                  your ring in the Oura app.
                </p>
              )}
              {data?.warnings?.map((warning, i) => (
                <div className="data-warning" key={i}>
                  {warning}
                </div>
              ))}
            </div>
          )}
          {data?.connected && (
            <MoreHealth
              collections={data.collections || {}}
              selected={selected}
              month={month}
            />
          )}
          {data?.connected && (
            <div className="sync-status" role="status">
              {data.lastSyncedAt
                ? `Last fully synced: ${new Date(data.lastSyncedAt).toLocaleString()}`
                : "This month has not completed a full sync yet."}{" "}
              · Refreshes limited to every 15 minutes
            </div>
          )}
          <nav aria-label="Privacy and terms" className="policy-footer">
            <a href="/privacy">Privacy policy</a>
            <a href="/terms">Terms of service</a>
          </nav>
          <footer>
            <span>
              <Leaf size={13} /> A space for awareness, one day at a time.
            </span>
            <span>
              {data?.source === "oura"
                ? "Personal Oura data"
                : "Preview · Sample data"}{" "}
              <i /> Oura Insights Dashboard
            </span>
          </footer>
        </div>
      </main>
      {settings && (
        <div className="modal-backdrop" onClick={() => setSettings(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            className="settings-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close icon-button"
              aria-label="Close settings"
              onClick={() => setSettings(false)}
              autoFocus
            >
              <X size={20} />
            </button>
            <div className="modal-ring">
              <span className="mini-ring" />
            </div>
            <div className="eyebrow">YOUR RING, YOUR RHYTHM</div>
            <h2 id="settings-title">Make this space yours.</h2>
            <p>
              Connect your Oura account to explore your actual sleep, readiness,
              activity, and stress. Your Oura tokens are encrypted in your
              private database. Your browser holds only an encrypted sign-in
              session.
            </p>
            {data?.configured ? (
              <>
                <div className="setup-step">
                  <ShieldCheck size={20} />
                  <div>
                    <strong>Your Oura integration is configured</strong>
                    <p>
                      Continue to Oura to authorize access to your daily
                      information and the email used to verify your account.
                    </p>
                  </div>
                </div>
                <a className="button primary full" href="/api/oura/connect">
                  {data.connected ? "Reconnect your Oura" : "Continue to Oura"}
                  <ArrowUpRight size={17} />
                </a>
              </>
            ) : (
              <>
                <div className="setup-step">
                  <span className="step-number">1</span>
                  <div>
                    <strong>Create your Oura application</strong>
                    <p>
                      Register a personal application in the{" "}
                      <a
                        href="https://cloud.ouraring.com/oauth/applications"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Oura developer portal <ArrowUpRight size={12} />
                      </a>
                      .
                    </p>
                  </div>
                </div>
                <div className="setup-step">
                  <span className="step-number">2</span>
                  <div>
                    <strong>Add your callback URL</strong>
                    <code>
                      {data?.callbackUrl ||
                        "http://127.0.0.1:3000/api/oura/callback"}
                    </code>
                    <p>
                      The callback must exactly match APP_URL in your
                      environment configuration.
                    </p>
                  </div>
                </div>
                <div className="setup-step">
                  <span className="step-number">3</span>
                  <div>
                    <strong>Configure your private connection</strong>
                    <p>
                      {data?.callbackUrl?.startsWith("https:") ? (
                        <>
                          Add your Oura client ID and secret as{" "}
                          <code>OURA_CLIENT_ID</code> and{" "}
                          <code>OURA_CLIENT_SECRET</code> in this project's
                          production environment, then redeploy.
                        </>
                      ) : (
                        <>
                          Set the values listed in <code>.env.example</code> in
                          your private <code>.env.local</code> file, then
                          restart the development server.
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <div className="setup-footnote">
                  We’ll connect your ring together once these credentials are
                  ready. Keep secrets in your local environment.
                </div>
              </>
            )}
            {data?.connected && (
              <p>
                Disconnecting stops scheduled syncing and signs out all
                browsers. Saved measurements remain in your database.
              </p>
            )}
            {data?.connected && (
              <button className="button disconnect full" onClick={disconnect}>
                <LogOut size={15} />
                Disconnect Oura
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
