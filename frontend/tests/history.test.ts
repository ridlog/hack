import { describe, expect, it } from "vitest";

import {
  aggregateWeeklyCrutches,
  buildMetricSeries,
  layoutTrend,
  getMetricChange,
  replacementForCrutch,
  startOfLocalWeek,
} from "../src/lib/history";
import type { HistorySessionT } from "../src/lib/api";

function session(overrides: Partial<HistorySessionT>): HistorySessionT {
  return {
    id: "s1",
    created_at: "2026-09-29T10:00:00+08:00",
    question: "Demo question",
    scenario: "speech",
    duration_s: 90,
    metrics: {
      filler_rate: null,
      note_ratio: null,
      pitch_range: null,
      net_wpm: null,
    },
    crutch_counts: {},
    ...overrides,
  };
}

describe("history metric series", () => {
  it("keeps chronological order, null gaps, and single visible points", () => {
    const series = buildMetricSeries(
      [
        session({ id: "new", created_at: "2026-10-03T10:00:00+08:00", metrics: { filler_rate: 3, note_ratio: null, pitch_range: null, net_wpm: null } }),
        session({ id: "old", created_at: "2026-10-01T10:00:00+08:00", metrics: { filler_rate: null, note_ratio: null, pitch_range: null, net_wpm: null } }),
        session({ id: "mid", created_at: "2026-10-02T10:00:00+08:00", metrics: { filler_rate: 9, note_ratio: null, pitch_range: null, net_wpm: null } }),
      ],
      "filler_rate",
      "all",
    );

    expect(series.map((p) => p.id)).toEqual(["old", "mid", "new"]);
    expect(series.map((p) => p.value)).toEqual([null, 9, 3]);
    expect(series.map((p) => p.ordinal)).toEqual([0, 1, 2]);
    const single = layoutTrend(buildMetricSeries([session({ id: "only", metrics: { filler_rate: 4, note_ratio: null, pitch_range: null, net_wpm: null } })], "filler_rate", "all"), "filler_rate");
    expect(single.paths).toEqual([]);
    expect(single.points[0].x).toBe((single.left + single.right) / 2);
  });

  it("compares the latest valid point only with the previous valid point in the same scenario", () => {
    const change = getMetricChange(
      [
        session({ id: "speech-old", scenario: "speech", created_at: "2026-10-01T10:00:00+08:00", metrics: { filler_rate: 9, note_ratio: null, pitch_range: null, net_wpm: null } }),
        session({ id: "interview-mid", scenario: "interview", created_at: "2026-10-02T10:00:00+08:00", metrics: { filler_rate: 1, note_ratio: null, pitch_range: null, net_wpm: null } }),
        session({ id: "speech-new", scenario: "speech", created_at: "2026-10-03T10:00:00+08:00", metrics: { filler_rate: 3, note_ratio: null, pitch_range: null, net_wpm: null } }),
      ],
      "filler_rate",
      "all",
    );

    expect(change).toMatchObject({
      latestId: "speech-new",
      previousId: "speech-old",
      delta: -6,
      scenario: "speech",
      improved: true,
    });
  });
});

describe("weekly crutches", () => {
  it("uses a Monday local calendar week boundary", () => {
    expect(startOfLocalWeek(new Date("2026-10-04T23:30:00+08:00")).toISOString()).toBe(
      new Date(2026, 8, 28).toISOString(),
    );
    expect(startOfLocalWeek(new Date("2026-10-05T00:30:00+08:00")).toISOString()).toBe(
      new Date(2026, 9, 5).toISOString(),
    );
  });

  it("aggregates this week's crutch counts and gives concise replacements", () => {
    const result = aggregateWeeklyCrutches(
      [
        session({ id: "last-week", created_at: "2026-09-27T23:59:00+08:00", crutch_counts: { actually: 9 } }),
        session({ id: "a", created_at: "2026-09-28T00:01:00+08:00", crutch_counts: { actually: 2, basically: 1 } }),
        session({ id: "b", created_at: "2026-10-02T10:00:00+08:00", crutch_counts: { actually: 3, like: 4 } }),
      ],
      new Date("2026-10-04T12:00:00+08:00"),
    );

    expect(result.map((item) => [item.word, item.count, item.sessionIds])).toEqual([
      ["actually", 5, ["a", "b"]],
      ["like", 4, ["b"]],
      ["basically", 1, ["a"]],
    ]);
    expect(replacementForCrutch("actually")).toBe("The key point is...");
    expect(replacementForCrutch("unknown")).toBe("Pause, then say the point plainly.");
  });
});
