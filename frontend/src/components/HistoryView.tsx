import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

import { fetchHistory } from "../lib/api";
import type { HistoryResponseT, HistorySessionT } from "../lib/api";
import {
  METRICS,
  aggregateWeeklyCrutches,
  buildMetricSeries,
  formatDate,
  formatDuration,
  formatMetric,
  getMetricChange,
  metricDefinition,
  layoutTrend,
  sortNewestFirst,
} from "../lib/history";
import type { HistoryMetricKey, MetricPoint, ScenarioFilter } from "../lib/history";


export default function HistoryView(props: {
  onOpenSession: (id: string) => void;
  onNewPractice: () => void;
}) {
  const { onOpenSession, onNewPractice } = props;
  const [history, setHistory] = useState<HistoryResponseT | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [reloadKey, setReloadKey] = useState(0);
  const [metric, setMetric] = useState<HistoryMetricKey>("filler_rate");
  const [scenario, setScenario] = useState<ScenarioFilter>("all");
  const [activePoint, setActivePoint] = useState<MetricPoint | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    fetchHistory(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setHistory(data);
        setStatus("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setStatus("error");
      });
    return () => controller.abort();
  }, [reloadKey]);

  const sessions = history?.sessions ?? [];
  const series = useMemo(() => buildMetricSeries(sessions, metric, scenario), [sessions, metric, scenario]);
  const change = useMemo(() => getMetricChange(sessions, metric, scenario), [sessions, metric, scenario]);
  const weeklyCrutches = useMemo(() => aggregateWeeklyCrutches(sessions), [sessions]);
  const newest = useMemo(() => sortNewestFirst(sessions), [sessions]);
  const latestValue = change?.latest ?? null;
  const definition = metricDefinition(metric);

  if (status === "loading") {
    return (
      <section className="history-view history-view-loading" aria-label="Practice history">
        <div className="panel history-hero">
          <div role="status" className="muted">
            Loading practice history
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="history-skeleton-row" data-testid="history-skeleton-row" />
          ))}
        </div>
      </section>
    );
  }

  if (status === "error") {
    return (
      <section className="history-view" aria-label="Practice history">
        <div className="panel history-empty">
          <p className="panel-title">Practice history</p>
          <p>Unable to load practice history. Please try again.</p>
          <button className="btn" onClick={() => setReloadKey((key) => key + 1)}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (sessions.length === 0) {
    return (
      <section className="history-view" aria-label="Practice history">
        <div className="panel history-empty">
          <p className="panel-title">Practice history</p>
          <h1>Every practice counts.</h1>
          <p className="muted">Complete your first practice to track your progress here.</p>
          <button className="btn" onClick={onNewPractice}>
            Start a new practice
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="history-view" aria-label="Practice history">
      <div className="history-head">
        <div>
          <p className="panel-title">Progress over time</p>
          <h1 className="history-title">Your practice progress</h1>
          <p className="muted small">Practice in this browser · Saved for {history?.retention_days ?? 14} days</p>
        </div>
      </div>

      <div className="history-grid">
        <div className="panel history-trend-panel">
          <div className="history-controls" aria-label="History filters">
            <div className="history-segment" role="radiogroup" aria-label="Trend metric">
              {METRICS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="radio"
                  aria-checked={metric === item.key}
                  className={`history-segment-btn ${metric === item.key ? "is-active" : ""}`}
                  onClick={() => { setActivePoint(null); setMetric(item.key); }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="history-segment" role="radiogroup" aria-label="Scenario">
              {[
                ["all", "All"],
                ["speech", "Speech"],
                ["interview", "Q&A"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={scenario === key}
                  className={`history-segment-btn ${scenario === key ? "is-active" : ""}`}
                  onClick={() => { setActivePoint(null); setScenario(key as ScenarioFilter); }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="history-current">
            <div className="history-current-value mono">{formatMetric(latestValue, metric)}</div>
            <div className="muted">{definition.label}</div>
            {change && <div className="muted small">Latest recorded practice · {formatDate(sessions.find((s) => s.id === change.latestId)!.created_at)}</div>}
            {change?.delta !== null && change?.delta !== undefined ? (
              <div className={change.improved === true ? "history-change is-good" : "history-change"}>
                vs. previous {change.scenario === "speech" ? "speech" : "Q&A"}: {formatDelta(change.delta, metric)}
              </div>
            ) : (
              <div className="history-change muted">Practice this scenario again to compare your progress.</div>
            )}
          </div>

          <TrendChart
            metric={metric}
            points={series}
            activePoint={activePoint}
            onActivePoint={setActivePoint}
            onOpenSession={onOpenSession}
          />
        </div>

        <div className="panel history-crutch-card">
          <p className="panel-title">Frequent words this week</p>
          {weeklyCrutches.length === 0 ? (
            <p className="muted">No frequent crutch words this week.</p>
          ) : (
            <ul className="history-crutch-list">
              {weeklyCrutches.map((item) => (
                <li key={item.word} className="history-crutch-item">
                  <span className="mono history-crutch-word">{item.word}</span>
                  <span className="chip chip-amber">{item.count} times</span>
                  <span className="muted">{item.replacement}</span>
                  <button className="time-chip" onClick={() => onOpenSession(item.sessionIds[item.sessionIds.length - 1])}>
                    View source
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <section className="panel history-list-panel" aria-label="All practices">
        <p className="panel-title">All practices</p>
        <div className="history-list">
          {newest.map((session) => (
            <HistoryRow key={session.id} session={session} metric={metric} onOpenSession={onOpenSession} />
          ))}
        </div>
      </section>
    </section>
  );
}

function HistoryRow(props: {
  session: HistorySessionT;
  metric: HistoryMetricKey;
  onOpenSession: (id: string) => void;
}) {
  const { session, metric, onOpenSession } = props;
  return (
    <button
      className="history-row"
      onClick={() => onOpenSession(session.id)}
      aria-label={`${session.question}, ${session.scenario === "speech" ? "Speech" : "Q&A"}, ${formatDate(session.created_at)}`}
    >
      <span className={`chip ${session.scenario === "speech" ? "chip-amber" : "chip-teal"}`}>
        {session.scenario === "speech" ? "Speech" : "Q&A"}
      </span>
      <span className="history-row-main">
        <span className="history-row-title">{session.question}</span>
        <span className="muted small">
          {formatDate(session.created_at)} · {formatDuration(session.duration_s)}
        </span>
      </span>
      <span className="mono history-row-metric">{formatMetric(session.metrics[metric], metric)}</span>
    </button>
  );
}

function TrendChart(props: {
  metric: HistoryMetricKey;
  points: MetricPoint[];
  activePoint: MetricPoint | null;
  onActivePoint: (point: MetricPoint | null) => void;
  onOpenSession: (id: string) => void;
}) {
  const { metric, points, activePoint, onActivePoint, onOpenSession } = props;
  const chart = layoutTrend(points, metric);
  const valid = chart.points.filter((point) => point.value !== null);
  return (
    <div role="group" aria-label="Progress over time">
      <div className="history-chart-scroll">
        <div className="history-chart-canvas" style={{ width: chart.width, height: chart.height }}>
          <svg width={chart.width} height={chart.height} className="history-chart" aria-hidden="true">
            {chart.ticks.map((tick) => (
              <g key={tick.value}>
                <line x1={chart.left} x2={chart.right} y1={tick.y} y2={tick.y} className="history-gridline" />
                <text x={chart.left - 10} y={tick.y + 4} textAnchor="end" className="chart-label">{tick.value}</text>
              </g>
            ))}
            {chart.paths.map((path, index) => <path key={index} d={path} className="history-line" />)}
            {chart.points.map((point) => (
              <text key={point.id} x={point.x} y={chart.height - 12} textAnchor="middle" className="chart-label">
                {formatDate(point.createdAt)}
              </text>
            ))}
          </svg>
          {valid.map((point) => (
            <button
              key={point.id}
              type="button"
              className="history-chart-point"
              style={{ left: point.x, top: point.y! }}
              aria-label={`${point.question}, ${formatDate(point.createdAt)}，${formatMetric(point.value, metric)}`}
              onFocus={() => onActivePoint(point)}
              onBlur={() => onActivePoint(null)}
              onMouseEnter={() => onActivePoint(point)}
              onMouseLeave={() => onActivePoint(null)}
              onClick={() => onOpenSession(point.id)}
            ><span aria-hidden="true" /></button>
          ))}
        </div>
      </div>
      <div className="history-chart-foot">
        <span className="muted small">{valid.length === 1 ? "A few more practices will make your trend clearer." : valid.length === 0 ? metricDefinition(metric).empty : "Select a point to review that practice."}</span>
        <AnimatePresence mode="wait">
          {activePoint && (
            <motion.div role="tooltip" className="history-tooltip" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
              <strong>{activePoint.question}</strong>
              <span className="mono">{formatMetric(activePoint.value, metric)}</span>
              <span className="muted small">{formatDate(activePoint.createdAt)}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function formatDelta(delta: number, metric: HistoryMetricKey): string {
  const definition = metricDefinition(metric);
  const value = Math.abs(delta).toFixed(definition.precision);
  const sign = delta > 0 ? "+" : delta < 0 ? "-" : "";
  if (metric === "net_wpm") return `${sign}${value} wpm`;
  if (metric === "pitch_range") return `${sign}${value} semitones`;
  return `${sign}${value} percentage points`;
}
