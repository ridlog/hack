import type { StatsT } from "../lib/api";

export default function StatsStrip({ stats }: { stats: StatsT }) {
  const items = [
    {
      value: String(stats.filler_count),
      label: "填充词",
      sub: stats.filler_count ? "um / em / 嗯…" : "很干净",
      cls: stats.filler_count >= 5 ? "warn" : "",
    },
    {
      value: String(stats.pause_count),
      label: "停顿",
      sub: `累计 ${stats.pause_total_s.toFixed(1)}s`,
      cls: stats.pause_total_s >= 6 ? "warn" : "",
    },
    {
      value: String(stats.repeat_count),
      label: "同词连用",
      sub: stats.weak_filler_count ? `弱化词 ${stats.weak_filler_count} 次` : "无弱化词",
      cls: stats.repeat_count >= 3 ? "warn" : "",
    },
    {
      value: String(Math.round(stats.net_wpm)),
      label: "净语速 wpm",
      sub: rateComment(stats.net_wpm),
      cls: "",
    },
  ];
  return (
    <div className="stats-strip">
      {items.map((it) => (
        <div key={it.label} className={`stat ${it.cls}`}>
          <div className="stat-value mono">{it.value}</div>
          <div className="stat-label">{it.label}</div>
          <div className="stat-sub muted">{it.sub}</div>
        </div>
      ))}
    </div>
  );
}

function rateComment(wpm: number): string {
  if (wpm === 0) return "—";
  if (wpm < 95) return "偏慢，容易显得犹豫";
  if (wpm > 185) return "偏快，注意断句";
  return "处于舒适区";
}
