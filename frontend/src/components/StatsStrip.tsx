import { useEffect } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";

import type { StatsT } from "../lib/api";

/** 数字滚动：从 0 平滑涨到目标值。 */
function AnimatedNumber({ value, format = (v: number) => String(Math.round(v)) }: { value: number; format?: (v: number) => string }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    const controls = animate(mv, value, { duration: 0.9, ease: "easeOut" });
    return () => controls.stop();
  }, [value, mv]);
  return <motion.span>{text}</motion.span>;
}

export default function StatsStrip({ stats }: { stats: StatsT }) {
  const items = [
    {
      value: <AnimatedNumber value={stats.filler_count} />,
      label: "填充词",
      sub: stats.filler_count ? "um / em / 嗯…" : "很干净",
      cls: stats.filler_count >= 5 ? "warn" : "",
    },
    {
      value: <AnimatedNumber value={stats.pause_count} />,
      label: "停顿",
      sub: `累计 ${stats.pause_total_s.toFixed(1)}s`,
      cls: stats.pause_total_s >= 6 ? "warn" : "",
    },
    {
      value: <AnimatedNumber value={stats.repeat_count} />,
      label: "同词连用",
      sub: stats.weak_filler_count ? `弱化词 ${stats.weak_filler_count} 次` : "无弱化词",
      cls: stats.repeat_count >= 3 ? "warn" : "",
    },
    {
      value: <AnimatedNumber value={stats.net_wpm} />,
      label: "净语速 wpm",
      sub: rateComment(stats.net_wpm),
      cls: "",
    },
  ];
  return (
    <motion.div
      className="stats-strip"
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } } }}
    >
      {items.map((it) => (
        <motion.div
          key={it.label}
          className={`stat ${it.cls}`}
          variants={{
            hidden: { opacity: 0, y: 18 },
            show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 24 } },
          }}
        >
          <div className="stat-value mono">{it.value}</div>
          <div className="stat-label">{it.label}</div>
          <div className="stat-sub muted">{it.sub}</div>
        </motion.div>
      ))}
    </motion.div>
  );
}

function rateComment(wpm: number): string {
  if (wpm === 0) return "—";
  if (wpm < 95) return "偏慢，容易显得犹豫";
  if (wpm > 185) return "偏快，注意断句";
  return "处于舒适区";
}
