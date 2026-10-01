import { layoutTicks } from "../lib/timeline";
import type { MomentT } from "../lib/api";

const COLORS: Record<string, string> = {
  pause: "var(--teal)",
  filler: "var(--amber)",
  elongation: "var(--amber)",
  weak: "var(--amber)",
  repeat: "var(--rose)",
  opener: "var(--rose)",
  crutch: "var(--rose)",
};

export default function TimelineRibbon(props: {
  moments: MomentT[];
  duration: number;
  progress: number;
  onSeek: (t: number) => void;
}) {
  const ticks = layoutTicks(props.moments, props.duration);
  return (
    <div className="ribbon-wrap">
      <div
        className="ribbon"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          props.onSeek(((e.clientX - rect.left) / rect.width) * props.duration);
        }}
        role="slider"
        aria-label="时间轴"
        aria-valuemin={0}
        aria-valuemax={Math.round(props.duration)}
      >
        <div className="ribbon-progress" style={{ width: `${Math.min(props.progress * 100, 100)}%` }} />
        {ticks.map((t, i) => (
          <button
            key={i}
            className="tick"
            title={`${t.moment.detail} @ ${t.moment.start.toFixed(1)}s`}
            style={{
              left: `${t.percent}%`,
              background: COLORS[t.moment.type] ?? "var(--amber)",
            }}
            onClick={(e) => {
              e.stopPropagation();
              props.onSeek(Math.max(0, t.moment.start - 0.4));
            }}
          />
        ))}
      </div>
      <div className="legend">
        <span><i style={{ background: "var(--teal)" }} />停顿</span>
        <span><i style={{ background: "var(--amber)" }} />填充词/弱化词</span>
        <span><i style={{ background: "var(--rose)" }} />重复/句式</span>
      </div>
    </div>
  );
}
