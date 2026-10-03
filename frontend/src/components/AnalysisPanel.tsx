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
  const { stats, moments, sentences, rate_series: rateSeries } = props.session;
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
    label: "语气词",
    value: `${stats.filler_count} 个填充词，${fillerPct}%`,
    muted: fillerPct <= 3,
    tip: "目标 ≤3%：用停顿替代 um。",
    chips: fillerGroups.map((g) => ({ label: `${g.count} ${g.token}`, time: g.start })),
  });
  improve.push({
    key: "weak",
    label: "弱化词",
    value: `${stats.weak_filler_count} 次，${weakPct}%`,
    muted: weakPct <= 5,
    tip: "少用 like、you know，直接说结论。",
    chips: weakGroups.map((g) => ({ label: `${g.count} ${g.token}`, time: g.start })),
  });
  if (repeatMoments.length) {
    improve.push({
      key: "repeat",
      label: "重复",
      value: `${repeatMoments.length} 次连用`,
      tip: "连用多半是紧张。停一下，再说一遍。",
      chips: repeatMoments.map((m) => ({ label: m.detail, time: m.start })),
    });
  }
  if (topOpener && topOpener[1] >= 3) {
    improve.push({
      key: "opener",
      label: "句子开头语",
      value: `"${topOpener[0]}", ${openerPct}%`,
      tip: `${openerPct}% 的句子以 "${topOpener[0]}" 开头。多换几种承接：Additionally / What's more / On top of that。`,
      chips: openerChips(sentences, stats.top_openers).map((c) => ({
        label: `${fmtTime(c.time)} ${c.token}`,
        time: c.time,
      })),
    });
  }
  if (fillerPct <= 3) {
    good.push({
      key: "filler-clean",
      label: "语气词",
      value: `仅 ${stats.filler_count} 个，${fillerPct}%`,
      muted: true,
      tip: "填充词控制得很好，保持这个节奏。",
      chips: fillerGroups.map((g) => ({ label: `${g.count} ${g.token}`, time: g.start })),
    });
  }
  if (!repeatMoments.length) {
    good.push({
      key: "repeat-clean",
      label: "重复",
      value: "0 次连用",
      muted: true,
      tip: "没有同词连用，表达连贯。",
    });
  }

  const delivery: Row[] = [
    {
      key: "rate",
      label: "语速控制",
      value: `${Math.round(stats.net_wpm)} 词/分钟`,
      tip:
        stats.net_wpm < 95
          ? "语速偏慢，把句子连起来说。"
          : stats.net_wpm > 185
            ? "语速偏快，关键结论前停一拍。"
            : "语速舒适。",
      body: (
        <div className="rate-body">
          <RateGauge wpm={stats.net_wpm} />
          <div className="chart-title">语速变化</div>
          <RateChart points={rateSeries} duration={stats.duration_s || 1} currentTime={props.currentTime} onSeek={props.onSeek} />
        </div>
      ),
    },
    {
      key: "pitch",
      label: "语调表现",
      value:
        props.session.prosody.monotone === null
          ? "证据不足"
          : `${Math.round(props.session.prosody.mean_hz)} Hz · 跨度 ${props.session.prosody.range_st} 半音`,
      tip:
        props.session.prosody.monotone === null
          ? "有效语音太少，无法判断。"
          : props.session.prosody.monotone
            ? props.session.scenario === "speech"
              ? "语调偏平：关键句抬高音调，收尾放缓。"
              : "语调偏平像背稿。重点句稍作强调。"
            : props.session.scenario === "speech"
              ? "语调有起伏，保持。"
              : "语调自然，保持。",
      body: (
        <div className="rate-body">
          <div className="chart-title">音高曲线</div>
          <PitchChart points={props.session.pitch_series} duration={stats.duration_s || 1} />
        </div>
      ),
    },
  ];

  if (props.session.gaze) {
    const g = props.session.gaze;
    const notePct = Math.round(g.note_ratio * 100);
    delivery.push({
      key: "gaze",
      label: "眼神与表情",
      value: `看稿 ${notePct}% · 扫视 ${g.coverage}/3 区`,
      tip:
        notePct >= 15
          ? "少低头：要点记在心里，不是纸上。"
          : g.fixed_ratio >= 0.7
            ? "视线扫起来，别死盯一处。"
            : "眼神很稳，保持。",
      body: (
        <div className="rate-body">
          <div className="chart-title">九宫格=停留热度（下排=低头）· 条带=时间线 · 点格子跳到那一刻</div>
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
        <button className="arow-head" onClick={() => hasDetail && toggle(row.key)} disabled={!hasDetail}>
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
      <div className="panel-title num">表达分析</div>
      {good.length > 0 && (
        <>
          <div className="group-label">做得好</div>
          {good.map(renderRow)}
        </>
      )}
      <div className="group-label">可以改进</div>
      {improve.map(renderRow)}
      <div className="group-label">交付</div>
      {delivery.map(renderRow)}
    </div>
  );
}
