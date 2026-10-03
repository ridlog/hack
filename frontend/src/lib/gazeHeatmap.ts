import type { GazePointT } from "./api";

export interface GridResult {
  /** 3x3 停留时长（秒）。cells[row][col]：row0=抬头 row1=平视 row2=低头；col0=左 col1=中 col2=右。 */
  cells: number[][];
  /** 每个格子第一次被看向的时刻（秒），供"点击格子跳转那一刻"。 */
  firstT: number[][];
  /** 有效（有人脸）总时长（秒）。 */
  total: number;
}

const PITCH_LEVEL_MAX = -8; // 低于此 = 抬头
const PITCH_DOWN_MIN = 12; // 高于此 = 低头
const YAW_SIDE = 10;

export function zoneRowCol(pitch: number, yaw: number): { row: number; col: number } {
  const row = pitch < PITCH_LEVEL_MAX ? 0 : pitch >= PITCH_DOWN_MIN ? 2 : 1;
  const col = yaw <= -YAW_SIDE ? 0 : yaw >= YAW_SIDE ? 2 : 1;
  return { row, col };
}

/** 3x3 热区停留时长：相邻样本间距为该样本的停留时间，出画样本不计。 */
export function computeGrid(points: GazePointT[], duration: number): GridResult {
  const cells = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const firstT = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  let total = 0;

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    if (!a.face) continue;
    const b = points[i + 1];
    const tEnd = b ? b.t : duration;
    const dwell = Math.max(tEnd - a.t, 0);
    if (dwell <= 0) continue;
    const { row, col } = zoneRowCol(a.pitch, a.yaw);
    cells[row][col] += dwell;
    if (firstT[row][col] === 0) firstT[row][col] = a.t;
    total += dwell;
  }
  return { cells, firstT, total: Math.round(total * 100) / 100 };
}

/** 播放头所在格：取 t 之前最近的有人脸样本；无则 null。 */
export function cellAt(
  points: GazePointT[],
  t: number,
  duration: number,
): { row: number; col: number } | null {
  let active: GazePointT | null = null;
  for (const p of points) {
    if (p.t > t) break;
    if (p.face) active = p;
  }
  if (t >= duration && points.length) {
    for (let i = points.length - 1; i >= 0; i--) {
      if (points[i].face) {
        active = points[i];
        break;
      }
    }
  }
  if (!active) return null;
  return zoneRowCol(active.pitch, active.yaw);
}
