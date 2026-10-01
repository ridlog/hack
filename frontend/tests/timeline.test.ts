import { describe, expect, it } from "vitest";

import { layoutTicks } from "../src/lib/timeline";
import type { MomentT } from "../src/lib/api";

const moments = [
  { type: "pause", start: 10, end: 12, duration: 2, detail: "停顿 2.0s", sentence_index: null, word_indexes: null },
  { type: "filler", start: 10.4, end: 10.8, duration: null, detail: "um", sentence_index: null, word_indexes: null },
  { type: "repeat", start: 50, end: 51, duration: null, detail: '"I" ×2', sentence_index: null, word_indexes: null },
] as unknown as MomentT[];

describe("layoutTicks", () => {
  it("maps moments to percents and clusters near-duplicates", () => {
    const ticks = layoutTicks(moments, 100);
    expect(ticks.length).toBe(2);
    expect(ticks[0].percent).toBeCloseTo(10, 1);
    expect(ticks[0].moment.type).toBe("pause"); // 保留时长更长的那个
    expect(ticks[1].percent).toBeCloseTo(50, 1);
  });

  it("handles zero duration", () => {
    expect(layoutTicks(moments, 0)).toEqual([]);
  });
});
