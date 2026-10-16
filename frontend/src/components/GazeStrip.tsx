import type { GazePointT } from "../lib/api";

const W = 600;
const H = 34;

const ZONE_COLORS: Record<string, string> = {
  left: "var(--amber)",
  center: "var(--teal)",
  right: "var(--amber)",
};

/** 扫视条带：一眼看清"视线去了哪"。青色=居中，琥珀=偏左/偏右，玫红=低头看稿，暗条=无人脸。 */
export default function GazeStrip(props: { points: GazePointT[]; duration: number }) {
  const { points, duration } = props;
  if (!points.length) return null;
  const seg = (i: number) => {
    const a = points[i];
    const b = points[i + 1];
    const x0 = (a.t / Math.max(duration, 1e-6)) * W;
    const x1 = b ? (b.t / Math.max(duration, 1e-6)) * W : W;
    const fill = !a.face
      ? "var(--border)"
      : a.pitch >= 12
        ? "var(--rose)"
        : ZONE_COLORS[a.yaw <= -10 ? "left" : a.yaw >= 10 ? "right" : "center"] ?? "var(--teal)";
    return { x: x0, w: Math.max(x1 - x0, 2), fill };
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rate-chart" role="img" aria-label="Gaze timeline">
      {points.map((_, i) => {
        const s = seg(i);
        return <rect key={i} x={s.x} y={0} width={s.w} height={H} fill={s.fill} opacity={s.fill === "var(--border)" ? 0.5 : 0.85} />;
      })}
    </svg>
  );
}
