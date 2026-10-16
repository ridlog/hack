import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";

import { groupByToken, openerChips, pct } from "../lib/analysis";
import { fmtTime } from "../lib/fmt";
import type { MomentT, SessionT } from "../lib/api";
import GazeHeatmap from "./GazeHeatmap";
import PitchChart from "./PitchChart";
import RateChart from "./RateChart";
import RateGauge from "./RateGauge";

interface Row {
  key: string;
  label: string;
  value: string;
  muted?: boolean;
  tip?: string;
  chips?: { label: string; time: number }[];
  body?: ReactNode;
}

export default function AnalysisPanel(props: {
  session: SessionT;
  currentTime: number;
  onSeek: (t: number) => void;
}) {
  const { stats, moments, sentences, rate_series: rateSeries = [] } = props.session;
  const prosody = props.session.prosody ?? { monotone: null, mean_hz: 0, range_st: 0 };
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const fillerGroups = groupByToken(moments, ["filler", "elongation"]);
  const weakGroups = groupByToken(moments, ["weak", "crutch"]);
  const repeatMoments = moments.filter((m) => m.type === "repeat");
  const topOpener = Object.entries(stats.top_openers)[0];
  const fillerPct = pct(stats.filler_count, stats.word_count);
  const weakPct = pct(stats.weak_filler_count, stats.word_count);
  const openerPct = topOpener ? pct(topOpener[1], stats.sentence_count) : 0;

  const good: Row[] = [];
  const improve: Row[] = [];

  improve.push({
    key: "filler",
    label: "Fillers",
    value: `${stats.filler_count} fillers · ${fillerPct}%`,
    muted: fillerPct <= 3,
    tip: "Aim for ≤3% fillers. Pause instead of saying um.",
    chips: fillerGroups.map((g) => ({ label: `${g.count} ${g.token}`, time: g.start })),
  });
  improve.push({
    key: "weak",
    label: "Weak words",
    value: `${stats.weak_filler_count} occurrences · ${weakPct}%`,
    muted: weakPct <= 5,
    tip: "Use fewer phrases like “like” and “you know”. Get to the point.",
    chips: weakGroups.map((g) => ({ label: `${g.count} ${g.token}`, time: g.start })),
  });
  if (repeatMoments.length) {
    improve.push({
      key: "repeat",
      label: "Repetition",
      value: `${repeatMoments.length} repetitions`,
      tip: "Pause briefly before continuing instead of repeating a word.",
      chips: repeatMoments.map((m) => ({ label: m.detail, time: m.start })),
    });
  }
  if (topOpener && topOpener[1] >= 3) {
    improve.push({
      key: "opener",
      label: "Sentence openers",
      value: `"${topOpener[0]}", ${openerPct}%`,
      tip: `${openerPct}% of sentences start with "${topOpener[0]}". Vary your transitions: Additionally / What's more / On top of that.`,
      chips: openerChips(sentences, stats.top_openers).map((c) => ({
        label: `${fmtTime(c.time)} ${c.token}`,
        time: c.time,
      })),
    });
  }
  if (fillerPct <= 3) {
    good.push({
      key: "filler-clean",
      label: "Fillers",
      value: `Only ${stats.filler_count} fillers · ${fillerPct}%`,
      muted: true,
      tip: "Your fillers are under control. Keep this rhythm.",
      chips: fillerGroups.map((g) => ({ label: `${g.count} ${g.token}`, time: g.start })),
    });
  }
  if (!repeatMoments.length) {
    good.push({
      key: "repeat-clean",
      label: "Repetition",
      value: "0 repetitions",
      muted: true,
      tip: "No consecutive word repetition. Keep speaking smoothly.",
    });
  }

  const delivery: Row[] = [
    {
      key: "rate",
      label: "Speaking pace",
      value: `${Math.round(stats.net_wpm)} wpm`,
      tip:
        stats.net_wpm < 95
          ? "Try connecting your phrases for a steadier pace."
          : stats.net_wpm > 185
            ? "Slow down and pause before key points."
            : "Your pace is comfortable.",
      body: (
        <div className="rate-body">
          <RateGauge wpm={stats.net_wpm} />
          <div className="chart-title">Pace over time</div>
          <RateChart points={rateSeries} duration={stats.duration_s || 1} currentTime={props.currentTime} onSeek={props.onSeek} />
        </div>
      ),
    },
    {
      key: "pitch",
      label: "Vocal variety",
      value:
        prosody.monotone === null
          ? "Not enough evidence"
          : `${Math.round(prosody.mean_hz)} Hz · range ${prosody.range_st} semitones`,
      tip:
        prosody.monotone === null
          ? "Not enough voiced audio to assess vocal variety."
          : prosody.monotone
            ? props.session.scenario === "speech"
              ? "Add emphasis to key points and slow down at the end."
              : "Vary your pitch to emphasize key points."
            : props.session.scenario === "speech"
              ? "Your pitch varies well. Keep it up."
              : "Your intonation sounds natural.",
      body: (
        <div className="rate-body">
          <div className="chart-title">Pitch over time</div>
          <PitchChart points={props.session.pitch_series ?? []} duration={stats.duration_s || 1} />
        </div>
      ),
    },
  ];

  if (props.session.gaze) {
    const g = props.session.gaze;
    const notePct = Math.round(g.note_ratio * 100);
    delivery.push({
      key: "gaze",
      label: "Eye contact",
      value: `Looking down ${notePct}% · coverage ${g.coverage}/3 zones`,
      tip:
        notePct >= 15
          ? "Look up more often. Keep key points in mind."
          : g.fixed_ratio >= 0.7
            ? "Share your gaze across the audience."
            : "Your eye contact is steady.",
      body: (
        <div className="rate-body">
          <div className="chart-title">Gaze heatmap · Bottom row: looking down · Select a cell to replay</div>
          <GazeHeatmap points={props.session.gaze_series} duration={stats.duration_s || 1} currentTime={props.currentTime} onSeek={props.onSeek} />
        </div>
      ),
    });
  }

  const renderRow = (row: Row) => {
    const isOpen = open.has(row.key);
    const hasDetail = Boolean(row.tip || row.chips?.length || row.body);
    return (
      <div key={row.key} className={`arow ${isOpen ? "open" : ""} ${row.muted ? "muted-row" : ""}`}>
        <button className="arow-head" onClick={() => hasDetail && toggle(row.key)} disabled={!hasDetail} aria-expanded={hasDetail ? isOpen : undefined}>
          <span className={`caret ${hasDetail ? "" : "hidden"}`}>{isOpen ? "⌄" : "›"}</span>
          <span className="arow-label">{row.label}</span>
          <span className="arow-value">{row.value}</span>
        </button>
        {isOpen && hasDetail && (
          <AnimatePresence initial={false}>
            <motion.div
              key="body"
              className="arow-body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24, ease: "easeOut" }}
              style={{ overflow: "hidden" }}
            >
              {row.body}
              {row.tip && <p className="arow-tip">{row.tip}</p>}
              {row.chips && row.chips.length > 0 && (
                <div className="chip-row">
                  {row.chips.map((c, i) => (
                    <button key={i} className="evi-chip" onClick={() => props.onSeek(Math.max(0, c.time - 0.3))}>
                      {c.label} <span className="play-dot">▶</span>
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    );
  };

  return (
    <div className="panel analysis">
      <h2 className="panel-title">Delivery analysis</h2>
      {good.length > 0 && (
        <>
          <div className="group-label">Strengths</div>
          {good.map(renderRow)}
        </>
      )}
      <div className="group-label">To improve</div>
      {improve.map(renderRow)}
      <div className="group-label">Delivery</div>
      {delivery.map(renderRow)}
    </div>
  );
}
