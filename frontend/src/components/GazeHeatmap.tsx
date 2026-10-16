import { useState } from "react";

import { computeGrid, zoneRowCol } from "../lib/gazeHeatmap";
import type { GazePointT } from "../lib/api";

const W = 560;

type Cell = { row: number; col: number };

const sameCell = (s: GazePointT, c: Cell): boolean => {
  const { row, col } = zoneRowCol(s.pitch, s.yaw);
  return row === c.row && col === c.col;
};

const cellName = (row: number, col: number): string =>
  `${["Looking up", "Level", "Looking down"][row]}·${["Left", "Center", "Right"][col]}`;

/** 3x3 热区图（停留热度）+ 联动时间条。
 *  点格子 = 跳到首次看向那格并高亮该区的所有片段；播放时当前格子亮起。 */
export default function GazeHeatmap(props: {
  points: GazePointT[];
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
}) {
  const { points, duration, currentTime, onSeek } = props;
  const grid = computeGrid(points, duration);
  const [selected, setSelected] = useState<Cell | null>(null);
  const maxDwell = Math.max(...grid.cells.flat(), 1e-6);
  const clampedTime = Math.min(currentTime, duration);
  const active = points.reduce<GazePointT | null>((acc, p) => (p.face && p.t <= clampedTime ? p : acc), null);
  const activeCell = active ? zoneRowCol(active.pitch, active.yaw) : null;

  return (
    <div className="gaze-wrap">
      <div className="gaze-grid" role="img" aria-label="Gaze grid: looking up, level, and down">
        {[0, 1, 2].map((row) =>
          [0, 1, 2].map((col) => {
            const dwell = grid.cells[row][col];
            const intensity = dwell / maxDwell;
            const isLive = activeCell && activeCell.row === row && activeCell.col === col;
            const isSelected = selected && selected.row === row && selected.col === col;
            return (
              <button
                key={`${row}-${col}`}
                className={`gaze-cell${isLive ? " live" : ""}${isSelected ? " picked" : ""}`}
                title={`${cellName(row, col)} · ${dwell.toFixed(1)}s${dwell > 0 ? " · Select to replay" : ""}`}
                style={{
                  background:
                    dwell > 0
                      ? `rgba(${row === 2 ? "161, 68, 85" : "42, 105, 86"}, ${0.15 + 0.7 * intensity})`
                      : undefined,
                }}
                onClick={() => {
                  if (grid.cells[row][col] <= 0) return;
                  onSeek(Math.max(0, grid.firstT[row][col] - 0.4));
                  setSelected({ row, col });
                }}
              >
                {dwell > 0 && (
                  <span className="cell-label mono">{Math.round((dwell / grid.total) * 100)}%</span>
                )}
              </button>
            );
          }),
        )}
      </div>

      <div className="gaze-strip-wrap">
        {points.map((s, i) => {
          const b = points[i + 1];
          const left = (s.t / Math.max(duration, 1e-6)) * 100;
          const right = b ? (b.t / Math.max(duration, 1e-6)) * 100 : 100;
          const dim = selected && !(s.face && sameCell(s, selected));
          const fill = !s.face
            ? "var(--border)"
            : s.pitch >= 12
              ? "var(--rose)"
              : s.yaw <= -10 || s.yaw >= 10
                ? "var(--amber)"
                : "var(--teal)";
          return (
            <div
              key={i}
              className="gaze-seg"
              style={{ left: `${left}%`, width: `${Math.max(right - left, 0.5)}%`, background: fill, opacity: dim ? 0.22 : 0.85 }}
            />
          );
        })}
        <div className="gaze-playhead" style={{ left: `${(clampedTime / Math.max(duration, 1e-6)) * 100}%` }} />
      </div>
    </div>
  );
}
