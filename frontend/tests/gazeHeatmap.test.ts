import { describe, expect, it } from "vitest";

import { cellAt, computeGrid } from "../src/lib/gazeHeatmap";
import type { GazePointT } from "../src/lib/api";

const P = (t: number, pitch: number, yaw: number, face = true): GazePointT =>
  ({ t, pitch, yaw, smile: 0.3, face }) as GazePointT;

describe("computeGrid", () => {
  it("maps pitch/yaw to 3x3 cells with dwell seconds", () => {
    // 4Hz 采样：平视居中 4s + 低头 2s + 左侧抬头 2s
    const pts: GazePointT[] = [];
    for (let i = 0; i < 16; i++) pts.push(P(i * 0.25, 0, 0));
    for (let i = 0; i < 8; i++) pts.push(P(4 + i * 0.25, 20, 0));
    for (let i = 0; i < 8; i++) pts.push(P(6 + i * 0.25, -20, -30));
    const g = computeGrid(pts, 8);
    expect(g.cells[1][1]).toBeCloseTo(4, 0); // 平视居中
    expect(g.cells[2][1]).toBeCloseTo(2, 0); // 低头居中
    expect(g.cells[0][0]).toBeCloseTo(2, 0); // 抬头偏左
    expect(g.firstT[2][1]).toBeCloseTo(4, 0);
    expect(g.total).toBeCloseTo(8, 0);
  });

  it("excludes face-lost samples from dwell", () => {
    const pts = [P(0, 0, 0), P(1, 0, 0), P(2, 0, 0, false), P(3, 0, 0)];
    const g = computeGrid(pts, 4);
    expect(g.total).toBeCloseTo(3, 0);
  });

  it("down-row cells flagged for rose tint via row 2", () => {
    const pts = [P(0, 30, 5), P(1, 30, 5), P(2, 30, 5)];
    const g = computeGrid(pts, 3);
    expect(g.cells[2][1]).toBeCloseTo(3, 0);
  });
});

describe("cellAt", () => {
  const pts = [P(0, 0, 0), P(2, 20, 0), P(4, -20, -30)];

  it("returns the cell active at time t", () => {
    expect(cellAt(pts, 1, 6)).toEqual({ row: 1, col: 1 }); // 首段仍覆盖
    expect(cellAt(pts, 2.5, 6)).toEqual({ row: 2, col: 1 }); // 低头段
    expect(cellAt(pts, 3, 6)).toEqual({ row: 2, col: 1 });
    expect(cellAt(pts, 5, 6)).toEqual({ row: 0, col: 0 }); // 左侧抬头
    expect(cellAt(pts, 0.5, 6)).toEqual({ row: 1, col: 1 });
  });

  it("returns null when no face at t", () => {
    const lost = [P(0, 0, 0, false), P(2, 0, 0)];
    expect(cellAt(lost, 0.5, 2)).toBeNull();
  });
});
