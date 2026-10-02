import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";

import { groupByToken, openerChips, pct } from "../lib/analysis";
import { fmtTime } from "../lib/fmt";
import type { MomentT, SessionT } from "../lib/api";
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
    tip: "目标：占比 ≤3%。用停顿替代 um——停顿在听者耳中是从容，um 是心虚。",
    chips: fillerGroups.map((g) => ({ label: `${g.count} ${g.token}`, time: g.start })),
  });
  improve.push({
    key: "weak",
    label: "弱化词",
    value: `${stats.weak_filler_count} 次，${weakPct}%`,
    muted: weakPct <= 5,
    tip: "like / you know / basically 会稀释信息密度，试着直接说结论。",
    chips: weakGroups.map((g) => ({ label: `${g.count} ${g.token}`, time: g.start })),
  });
  if (repeatMoments.length) {
    improve.push({
      key: "repeat",
      label: "重复",
      value: `${repeatMoments.length} 次连用`,
      tip: "同词连用多因紧张——宁可停顿呼吸，也不要复读同一个词。",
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
          ? "语速偏慢，容易显得犹豫——试着把句子连起来说，在逗号处少停半拍。"
          : stats.net_wpm > 185
            ? "语速偏快，面试官可能跟不上——在关键结论前停顿一拍。"
            : "你的语速听起来很轻松，处在对话式的舒适区。",
      body: (
        <div className="rate-body">
          <RateGauge wpm={stats.net_wpm} />
          <div className="chart-title">语速变化 · 青色带为舒适区，点击曲线任意位置回放</div>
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
          ? "有效语音太少，暂时无法判断语调。"
          : props.session.prosody.monotone
            ? props.session.scenario === "speech"
              ? "整段语调偏平——演讲里单调是头号敌人。试着在关键句抬高音调、在收尾放低放缓。"
              : "语调偏平会显得像背稿。重点句稍作强调，疑问处自然上扬。"
            : props.session.scenario === "speech"
              ? "语调有起伏，观众跟得上你的情绪节奏——保持。"
              : "语调自然，有强调有过渡——保持。",
      body: (
        <div className="rate-body">
          <div className="chart-title">音高起伏曲线 · 玫红色线越高音调越高</div>
          <PitchChart points={props.session.pitch_series} duration={stats.duration_s || 1} />
        </div>
      ),
    },
  ];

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
      <div className="panel-title num">表达分析 · 点开看证据，点证据回放</div>
      {good.length > 0 && (
        <>
          <div className="group-label">✦ 哪里做得好</div>
          {good.map(renderRow)}
        </>
      )}
      <div className="group-label">✦ 哪些方面可以改进</div>
      {improve.map(renderRow)}
      <div className="group-label">✦ 交付</div>
      {delivery.map(renderRow)}
    </div>
  );
}
