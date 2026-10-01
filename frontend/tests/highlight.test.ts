import { describe, expect, it } from "vitest";

import { buildTokenSegments } from "../src/lib/highlight";
import type { MomentT } from "../src/lib/api";

const words = ["Um", "I", "think", "like", "like", "seriously."];

const moments = [
  { type: "filler", start: 0, end: 0.2, duration: null, detail: "Um", sentence_index: 0, word_indexes: [0, 0] },
  { type: "repeat", start: 1, end: 1.4, duration: null, detail: '"like" ×2', sentence_index: 0, word_indexes: [3, 4] },
] as unknown as MomentT[];

describe("buildTokenSegments", () => {
  it("groups consecutive same-kind tokens", () => {
    expect(buildTokenSegments(words, moments, 0)).toEqual([
      { kind: "filler", text: "Um" },
      { kind: "plain", text: "I think" },
      { kind: "repeat", text: "like like" },
      { kind: "plain", text: "seriously." },
    ]);
  });

  it("ignores moments from other sentences", () => {
    const segs = buildTokenSegments(words, moments, 1);
    expect(segs).toEqual([{ kind: "plain", text: words.join(" ") }]);
  });

  it("maps weak/crutch to weak kind", () => {
    const m = [
      { type: "weak", start: 0, end: 0.2, duration: null, detail: "like", sentence_index: 0, word_indexes: [3, 3] },
    ] as unknown as MomentT[];
    const segs = buildTokenSegments(words, m, 0);
    expect(segs).toContainEqual({ kind: "weak", text: "like" });
  });
});
