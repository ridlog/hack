import type { PitchPointT } from "../lib/api";

const W = 600;
const H = 150;
const PAD_X = 8;
const HZ_LO = 60;
const HZ_HI = 320;

const y = (hz: number) => H - 12 - ((Math.min(Math.max(hz, HZ_LO), HZ_HI) - HZ_LO) / (HZ_HI - HZ_LO)) * (H - 24);
const x = (t: number, duration: number) => PAD_X + (t / Math.max(duration, 1e-6)) * (W - PAD_X * 2);

/** 语调曲线：音高随时间起伏，演讲的生命线。 */
export default function PitchChart(props: { points: PitchPointT[]; duration: number }) {
  const { points, duration } = props;
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.t, duration).toFixed(1)} ${y(p.hz).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rate-chart" role="img" aria-label="Pitch contour">
      {points.length > 1 && <path d={path} stroke="var(--rose)" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.85" />}
      {points.length === 1 && <circle cx={x(points[0].t, duration)} cy={y(points[0].hz)} r="4" fill="var(--rose)" />}
      {points.length === 0 && (
        <text x={W / 2} y={H / 2} textAnchor="middle" className="chart-label">
          Not enough voiced audio to display pitch
        </text>
      )}
      <text x={4} y={y(HZ_HI) + 4} className="chart-label mono">{HZ_HI}Hz</text>
      <text x={4} y={y(HZ_LO) + 4} className="chart-label mono">{HZ_LO}Hz</text>
      <text x={PAD_X} y={H - 1} className="chart-label mono">0:00</text>
      <text x={W - PAD_X} y={H - 1} textAnchor="end" className="chart-label mono">
        {Math.floor(duration / 60)}:{String(Math.floor(duration % 60)).padStart(2, "0")}
      </text>
    </svg>
  );
}
