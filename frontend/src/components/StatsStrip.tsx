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
      label: "Fillers",
      sub: stats.filler_count ? "um / uh / em…" : "None detected",
      cls: stats.filler_count >= 5 ? "warn" : "",
    },
    {
      value: <AnimatedNumber value={stats.pause_count} />,
      label: "Pauses",
      sub: `Total ${stats.pause_total_s.toFixed(1)}s`,
      cls: stats.pause_total_s >= 6 ? "warn" : "",
    },
    {
      value: <AnimatedNumber value={stats.repeat_count} />,
      label: "Repetitions",
      sub: stats.weak_filler_count ? `Weak fillers ${stats.weak_filler_count} times` : "No weak fillers",
      cls: stats.repeat_count >= 3 ? "warn" : "",
    },
    {
      value: <AnimatedNumber value={stats.net_wpm} />,
      label: "Net pace wpm",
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
  if (wpm < 95) return "Slow";
  if (wpm > 185) return "Fast";
  return "Comfortable";
}
