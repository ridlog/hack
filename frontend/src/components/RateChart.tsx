import { fmtTime } from "../lib/fmt";
import type { RatePointT } from "../lib/api";

const W = 600;
const H = 190;
const PAD_X = 8;
const WPM_LO = 60;
const WPM_HI = 200;
const BAND_LO = 95;
const BAND_HI = 175;

const y = (wpm: number) => H - 14 - ((wpm - WPM_LO) / (WPM_HI - WPM_LO)) * (H - 28);
const x = (t: number, duration: number) => PAD_X + (t / Math.max(duration, 1e-6)) * (W - PAD_X * 2);

export default function RateChart(props: {
  points: RatePointT[];
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
}) {
  const { points, duration, currentTime, onSeek } = props;
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.t, duration).toFixed(1)} ${y(p.wpm).toFixed(1)}`)
    .join(" ");
  const playheadX = x(Math.min(currentTime, duration), duration);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="rate-chart"
      onClick={(e) => {
        const rect = (e.target as SVGElement).closest("svg")!.getBoundingClientRect();
        const frac = (e.clientX - rect.left) / rect.width;
        onSeek(Math.max(0, Math.min(1, frac)) * duration);
      }}
    >
      {/* 舒适带 95–175 wpm */}
      <rect x={PAD_X} y={y(BAND_HI)} width={W - PAD_X * 2} height={y(BAND_LO) - y(BAND_HI)} fill="rgba(57, 211, 187, 0.08)" />
      <line x1={PAD_X} y1={y(BAND_LO)} x2={W - PAD_X} y2={y(BAND_LO)} stroke="rgba(57, 211, 187, 0.25)" strokeDasharray="4 4" />
      <line x1={PAD_X} y1={y(BAND_HI)} x2={W - PAD_X} y2={y(BAND_HI)} stroke="rgba(57, 211, 187, 0.25)" strokeDasharray="4 4" />

      {points.length > 1 && <path d={path} stroke="var(--teal)" strokeWidth="2.5" fill="none" strokeLinecap="round" />}
      {points.length === 1 && (
        <circle cx={x(points[0].t, duration)} cy={y(points[0].wpm)} r="4" fill="var(--teal)" />
      )}

      <line x1={playheadX} y1={8} x2={playheadX} y2={H - 12} stroke="var(--amber)" strokeWidth="1.5" strokeDasharray="5 4" />

      <text x={4} y={y(WPM_LO) + 4} className="chart-label mono">{WPM_LO}</text>
      <text x={4} y={y(WPM_HI) + 4} className="chart-label mono">{WPM_HI}</text>
      <text x={PAD_X} y={H - 1} className="chart-label mono">0:00</text>
      <text x={W - PAD_X} y={H - 1} textAnchor="end" className="chart-label mono">{fmtTime(duration)}</text>
    </svg>
  );
}
