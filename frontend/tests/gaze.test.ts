import { describe, expect, it } from "vitest";

import { GazeCollector, headMetrics, type Landmark } from "../src/lib/camera";

/** 合成一张"正视"的脸：双眼在外侧、鼻尖居中、下巴在下方。 */
function neutralFace(): Landmark[] {
  const pts: Landmark[] = [];
  for (let i = 0; i < 478; i++) pts.push({ x: 0.5, y: 0.5 });
  pts[33] = { x: 0.42, y: 0.42 }; // 左眼外角
  pts[263] = { x: 0.58, y: 0.42 }; // 右眼外角
  pts[1] = { x: 0.5, y: 0.55 }; // 鼻尖
  pts[152] = { x: 0.5, y: 0.8 }; // 下巴
  pts[234] = { x: 0.35, y: 0.5 }; // 左耳
  pts[454] = { x: 0.65, y: 0.5 }; // 右耳
  return pts;
}

describe("headMetrics", () => {
  it("neutral face gives ~0 yaw and stable smile", () => {
    const m = headMetrics(neutralFace(), new Map([["mouthSmileLeft", 0.6], ["mouthSmileRight", 0.4]]));
    expect(Math.abs(m.yaw)).toBeLessThan(2);
    expect(m.smile).toBeCloseTo(0.5);
    expect(m.face).toBe(true);
  });

  it("head turned left yields negative yaw", () => {
    const pts = neutralFace();
    pts[1] = { x: 0.42, y: 0.55 }; // 鼻尖左移
    const m = headMetrics(pts, new Map());
    expect(m.yaw).toBeLessThan(-10);
  });

  it("head down increases pitch vs neutral", () => {
    const neutral = headMetrics(neutralFace(), new Map()).pitch;
    const pts = neutralFace();
    pts[1] = { x: 0.5, y: 0.62 }; // 鼻尖下移
    const down = headMetrics(pts, new Map()).pitch;
    expect(down - neutral).toBeGreaterThan(12);
  });
});

describe("GazeCollector", () => {
  it("normalizes to per-session baseline", () => {
    const c = new GazeCollector();
    for (let i = 0; i < 10; i++) c.add(50 + 0.5, 0 + 0.5, 0.3); // 基线期
    for (let i = 0; i < 100; i++) c.add(70, -20, 0.5); // 低头+左偏
    const series = c.build(200);
    expect(series.length).toBeGreaterThan(90);
    const base = series[0];
    expect(Math.abs(base.pitch)).toBeLessThan(3); // 基线期归零
    const last = series[series.length - 1];
    expect(last.pitch).toBeGreaterThan(12); // 低头显著为正
    expect(last.yaw).toBeLessThan(-10);
    expect(last.face).toBe(true);
  });

  it("never-seen-face yields empty series (no baseline)", () => {
    const c = new GazeCollector();
    c.addLost();
    expect(c.build(200)).toEqual([]);
  });
});
