const CX = 110;
const CY = 104;
const R = 84;
const WPM_MIN = 60;
const WPM_MAX = 190;

function pointAt(wpm: number, radius: number): { x: number; y: number } {
  const clamped = Math.max(WPM_MIN, Math.min(WPM_MAX, wpm));
  const theta = ((clamped - WPM_MIN) / (WPM_MAX - WPM_MIN)) * Math.PI; // 0..π
  return { x: CX - radius * Math.cos(theta), y: CY - radius * Math.sin(theta) };
}

function arcPath(fromWpm: number, toWpm: number, radius: number): string {
  const a = pointAt(fromWpm, radius);
  const b = pointAt(toWpm, radius);
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} A ${radius} ${radius} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}

export default function RateGauge({ wpm }: { wpm: number }) {
  const needle = pointAt(wpm, R - 16);
  return (
    <svg viewBox="0 0 220 128" className="gauge" role="img" aria-label={`Speaking pace ${Math.round(wpm)} words per minute`}>
      <path d={arcPath(WPM_MIN, WPM_MAX, R)} stroke="var(--border)" strokeWidth="10" fill="none" strokeLinecap="round" />
      <path d={arcPath(WPM_MIN, wpm, R)} stroke="var(--amber)" strokeWidth="10" fill="none" strokeLinecap="round" />
      <line
        x1={CX}
        y1={CY}
        x2={needle.x}
        y2={needle.y}
        stroke="var(--text)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx={CX} cy={CY} r="5" fill="var(--text)" />
      <text x={CX} y={CY - 18} textAnchor="middle" className="gauge-num mono">
        {Math.round(wpm)}
      </text>
      <text x={14} y={124} className="gauge-label">Slow</text>
      <text x={CX} y={16} textAnchor="middle" className="gauge-label">Conversational</text>
      <text x={206} y={124} textAnchor="end" className="gauge-label">Fast</text>
    </svg>
  );
}
