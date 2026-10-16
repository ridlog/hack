import type { HistorySessionT } from "./api";

export type HistoryMetricKey = "filler_rate" | "note_ratio" | "pitch_range" | "net_wpm";
export type ScenarioFilter = "all" | "speech" | "interview";

export interface MetricDefinition {
  key: HistoryMetricKey;
  label: string;
  unit: string;
  precision: number;
  lowerIsBetter: boolean | null;
  empty: string;
}

export interface MetricPoint {
  id: string;
  ordinal: number;
  createdAt: Date;
  question: string;
  scenario: HistorySessionT["scenario"];
  value: number | null;
}

export interface MetricChange {
  latestId: string;
  previousId: string | null;
  latest: number;
  previous: number | null;
  delta: number | null;
  scenario: HistorySessionT["scenario"];
  improved: boolean | null;
}

export interface WeeklyCrutch {
  word: string;
  count: number;
  replacement: string;
  sessionIds: string[];
}

export const METRICS: MetricDefinition[] = [
  { key: "filler_rate", label: "Filler rate", unit: "%", precision: 1, lowerIsBetter: true, empty: "No word count available." },
  { key: "note_ratio", label: "Looking down", unit: "%", precision: 1, lowerIsBetter: true, empty: "No gaze data available." },
  { key: "pitch_range", label: "Pitch range", unit: "st", precision: 1, lowerIsBetter: false, empty: "No pitch data available." },
  { key: "net_wpm", label: "Net pace", unit: "wpm", precision: 0, lowerIsBetter: null, empty: "No pace data available." },
];

export const historyMetrics = Object.fromEntries(METRICS.map((metric) => [metric.key, metric])) as Record<
  HistoryMetricKey,
  MetricDefinition
>;

export function metricDefinition(key: HistoryMetricKey): MetricDefinition {
  return historyMetrics[key] ?? METRICS[0];
}

export function sortChronological(sessions: HistorySessionT[]): HistorySessionT[] {
  return [...sessions].sort((a, b) => dateMs(a.created_at) - dateMs(b.created_at));
}

export function sortNewestFirst(sessions: HistorySessionT[]): HistorySessionT[] {
  return [...sessions].sort((a, b) => dateMs(b.created_at) - dateMs(a.created_at));
}

export function filterScenario(sessions: HistorySessionT[], filter: ScenarioFilter): HistorySessionT[] {
  return filter === "all" ? sessions : sessions.filter((session) => session.scenario === filter);
}

export function buildMetricSeries(
  sessions: HistorySessionT[],
  metric: HistoryMetricKey,
  filter: ScenarioFilter,
): MetricPoint[] {
  return sortChronological(filterScenario(sessions, filter)).map((session, ordinal) => ({
    id: session.id,
    ordinal,
    createdAt: new Date(session.created_at),
    question: session.question,
    scenario: session.scenario,
    value: metricValue(session, metric),
  }));
}

export function getMetricChange(
  sessions: HistorySessionT[],
  metric: HistoryMetricKey,
  filter: ScenarioFilter,
): MetricChange | null {
  const candidates = sortChronological(filterScenario(sessions, filter)).filter(
    (session) => metricValue(session, metric) !== null,
  );
  const latest = candidates[candidates.length - 1];
  if (!latest) return null;
  const latestValue = metricValue(latest, metric);
  if (latestValue === null) return null;
  const previous = [...candidates]
    .reverse()
    .find((session) => session.id !== latest.id && session.scenario === latest.scenario);
  const previousValue = previous ? metricValue(previous, metric) : null;
  const delta = previousValue === null ? null : latestValue - previousValue;
  const definition = metricDefinition(metric);
  return {
    latestId: latest.id,
    previousId: previous?.id ?? null,
    latest: latestValue,
    previous: previousValue,
    delta,
    scenario: latest.scenario,
    improved:
      delta === null || definition.lowerIsBetter === null
        ? null
        : definition.lowerIsBetter
          ? delta < 0
          : delta > 0,
  };
}

export function startOfLocalWeek(date = new Date()): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = start.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diff);
  start.setHours(0, 0, 0, 0);
  return start;
}

export function aggregateWeeklyCrutches(sessions: HistorySessionT[], now = new Date()): WeeklyCrutch[] {
  const start = startOfLocalWeek(now).getTime();
  const nextWeek = startOfLocalWeek(now);
  nextWeek.setDate(nextWeek.getDate() + 7);
  const end = Math.min(nextWeek.getTime(), now.getTime() + 1);
  const totals = new Map<string, { count: number; sessionIds: Set<string> }>();

  for (const session of sessions) {
    const created = dateMs(session.created_at);
    if (created < start || created >= end) continue;
    for (const [rawWord, rawCount] of Object.entries(session.crutch_counts ?? {})) {
      const word = rawWord.trim().toLowerCase();
      const count = Math.max(0, Math.trunc(rawCount));
      if (!word || !Number.isFinite(count) || count <= 0) continue;
      const entry = totals.get(word) ?? { count: 0, sessionIds: new Set<string>() };
      entry.count += count;
      entry.sessionIds.add(session.id);
      totals.set(word, entry);
    }
  }

  return [...totals.entries()]
    .map(([word, entry]) => ({
      word,
      count: entry.count,
      replacement: replacementForCrutch(word),
      sessionIds: [...entry.sessionIds],
    }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 5);
}

export function replacementForCrutch(word: string): string {
  const normalized = word.trim().toLowerCase();
  const replacements: Record<string, string> = {
    actually: "The key point is...",
    basically: "In short,...",
    like: "For example,...",
    "you know": "What matters here is...",
    literally: "More precisely,...",
    just: "I want to emphasize...",
    so: "The next point is...",
    really: "The main reason is...",
    "i mean": "To be precise,...",
    "sort of": "More precisely,...",
    "kind of": "More precisely,...",
  };
  return replacements[normalized] ?? "Pause, then say the point plainly.";
}

export function formatMetric(value: number | null, metric: HistoryMetricKey): string {
  if (value === null) return "Not enough data";
  const definition = metricDefinition(metric);
  if (metric === "net_wpm") return `${value.toFixed(0)}wpm`;
  if (metric === "pitch_range") return `${value.toFixed(definition.precision)}st`;
  return `${value.toFixed(definition.precision)}%`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatDate(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

export function shortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function metricValue(session: HistorySessionT, metric: HistoryMetricKey): number | null {
  const value = session.metrics?.[metric];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function dateMs(value: string): number {
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function layoutTrend(points: MetricPoint[], metric: HistoryMetricKey) {
  const width = Math.max(560, points.length * 68);
  const height = 240;
  const left = 48;
  const right = width - 28;
  const top = 22;
  const bottom = height - 38;
  const values = points.flatMap((point) => point.value === null ? [] : [point.value]);
  const ceiling = Math.max(...values, metric === "net_wpm" ? 180 : metric === "pitch_range" ? 6 : 10);
  const max = Math.ceil(ceiling / (metric === "net_wpm" ? 20 : 2)) * (metric === "net_wpm" ? 20 : 2);
  const positioned = points.map((point) => ({
    ...point,
    x: points.length === 1 ? (left + right) / 2 : left + point.ordinal / Math.max(points.length - 1, 1) * (right - left),
    y: point.value === null ? null : bottom - point.value / max * (bottom - top),
  }));
  const paths: string[] = [];
  let segment: string[] = [];
  for (const point of positioned) {
    if (point.y === null) {
      if (segment.length > 1) paths.push(segment.join(" "));
      segment = [];
    } else {
      segment.push(`${segment.length ? "L" : "M"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`);
    }
  }
  if (segment.length > 1) paths.push(segment.join(" "));
  return { width, height, left, right, top, bottom, max, points: positioned, paths,
    ticks: [0, max / 2, max].map((value) => ({ value, y: bottom - value / max * (bottom - top) })) };
}
