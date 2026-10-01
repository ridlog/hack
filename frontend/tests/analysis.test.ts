import { describe, expect, it } from "vitest";

import { groupByToken, openerChips, pct } from "../src/lib/analysis";
import type { MomentT, SentenceT } from "../src/lib/api";

const m = (type: string, detail: string, start: number): MomentT =>
  ({ type, start, end: start + 0.3, duration: null, detail, sentence_index: null, word_indexes: null }) as MomentT;

describe("groupByToken", () => {
  it("merges same token across case and counts", () => {
    const groups = groupByToken([m("filler", "Um,", 0.5), m("filler", "um", 2.5), m("weak", "like", 3.0)], ["filler"]);
    expect(groups).toEqual([
      { token: "um", count: 2, start: 0.5 },
      { token: "like", count: 1, start: 3.0 },
    ]);
  });

  it("filters by type", () => {
    const groups = groupByToken([m("filler", "um", 0.5), m("weak", "like", 3.0)], ["weak"]);
    expect(groups).toEqual([{ token: "like", count: 1, start: 3.0 }]);
  });
});

describe("openerChips", () => {
  it("lists sentence-start occurrences for counted openers", () => {
    const S = (text: string, start: number, firstWord: string): SentenceT =>
      ({ index: 0, start, end: start + 2, text, words: [{ text: firstWord, start, end: start + 0.3 }] }) as SentenceT;
    const sentences = [S("And I study AI.", 5.7, "And,"), S("I like it.", 8, "I"), S("And I work.", 11, "And")];
    expect(openerChips(sentences, { and: 2 })).toEqual([
      { token: "And", time: 5.7 },
      { token: "And", time: 11 },
    ]);
  });
});

describe("pct", () => {
  it("rounds percentages", () => {
    expect(pct(7, 100)).toBe(7);
    expect(pct(1, 3)).toBe(33);
    expect(pct(1, 0)).toBe(0);
  });
});
