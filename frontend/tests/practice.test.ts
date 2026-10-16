import { describe, expect, it, vi } from "vitest";

import type { SentenceT } from "../src/lib/api";
import {
  buildOriginalClip,
  createObjectUrlStore,
  pickEnglishVoice,
  supportsLocalPractice,
} from "../src/lib/practice";

const sentences: SentenceT[] = [
  {
    index: 0,
    start: 1,
    end: 4,
    text: "I want to say this in a better way.",
    words: [
      { text: "I", start: 1, end: 1.1 },
      { text: "want", start: 1.15, end: 1.4 },
      { text: "to", start: 1.42, end: 1.55 },
      { text: "say", start: 1.6, end: 1.85 },
      { text: "this", start: 1.9, end: 2.2 },
      { text: "in", start: 2.3, end: 2.42 },
      { text: "a", start: 2.45, end: 2.5 },
      { text: "better", start: 2.56, end: 2.9 },
      { text: "way.", start: 3.02, end: 3.35 },
    ],
  },
];

describe("buildOriginalClip", () => {
  it("uses exact quote word boundaries with 0.3s context", () => {
    expect(buildOriginalClip(sentences, "say this in a better way", 1.6)).toEqual({
      ok: true,
      start: 1.3,
      end: 3.65,
      quoteStart: 1.6,
      quoteEnd: 3.35,
    });
  });

  it("disables original evidence when timestamp is missing", () => {
    expect(buildOriginalClip(sentences, "say this", null)).toEqual({
      ok: false,
      reason: "The original clip has no timestamp. Listen to the model and record a take.",
    });
  });

  it("picks the repeated quote nearest to quote_time", () => {
    const repeated: SentenceT[] = [
      {
        index: 0,
        start: 0,
        end: 6,
        text: "I can explain it. I can explain it.",
        words: [
          { text: "I", start: 0.2, end: 0.3 },
          { text: "can", start: 0.32, end: 0.5 },
          { text: "explain", start: 0.52, end: 0.9 },
          { text: "it.", start: 0.92, end: 1.05 },
          { text: "I", start: 4, end: 4.1 },
          { text: "can", start: 4.12, end: 4.3 },
          { text: "explain", start: 4.32, end: 4.7 },
          { text: "it.", start: 4.72, end: 4.9 },
        ],
      },
    ];

    expect(buildOriginalClip(repeated, "I can explain it", 4)).toEqual({
      ok: true,
      start: 3.7,
      end: 5.2,
      quoteStart: 4,
      quoteEnd: 4.9,
    });
  });

  it("matches curly apostrophes and quotes across adjacent sentence splits", () => {
    const split: SentenceT[] = [
      {
        index: 0,
        start: 0,
        end: 1,
        text: "I'm ready",
        words: [
          { text: "I'm", start: 0.2, end: 0.45 },
          { text: "ready", start: 0.5, end: 0.8 },
        ],
      },
      {
        index: 1,
        start: 0.85,
        end: 1.5,
        text: "to begin.",
        words: [
          { text: "to", start: 0.9, end: 1 },
          { text: "begin.", start: 1.05, end: 1.35 },
        ],
      },
    ];

    expect(buildOriginalClip(split, "I’m ready to begin", 0.2)).toEqual({
      ok: true,
      start: 0,
      end: 1.65,
      quoteStart: 0.2,
      quoteEnd: 1.35,
    });
  });

  it("disables original evidence when quote cannot be matched exactly", () => {
    expect(buildOriginalClip(sentences, "say that better", 1.6)).toEqual({
      ok: false,
      reason: "The original quote could not be located precisely. Listen to the model and record a take.",
    });
  });
});

describe("local practice capability helpers", () => {
  it("reports missing browser APIs honestly", () => {
    expect(supportsLocalPractice({ speechSynthesis: {} as SpeechSynthesis, MediaRecorder: undefined })).toEqual({
      tts: true,
      recorder: false,
    });
  });

  it("requires an English local voice for offline TTS", () => {
    const local = { lang: "en-US", localService: true } as SpeechSynthesisVoice;
    const remote = { lang: "en-GB", localService: false } as SpeechSynthesisVoice;
    expect(pickEnglishVoice([remote, local])).toBe(local);
    expect(pickEnglishVoice([remote])).toBeNull();
    expect(pickEnglishVoice([{ lang: "zh-CN", localService: true } as SpeechSynthesisVoice])).toBeNull();
  });
});

describe("createObjectUrlStore", () => {
  it("revokes every managed blob URL exactly once", () => {
    const create = vi.fn((blob: Blob) => `blob:${blob.size}:${create.mock.calls.length}`);
    const revoke = vi.fn();
    const store = createObjectUrlStore(create, revoke);
    const first = store.add(new Blob(["a"]));
    const second = store.add(new Blob(["bb"]));

    expect(first).toBe("blob:1:1");
    expect(second).toBe("blob:2:2");

    store.clear();
    store.clear();

    expect(revoke).toHaveBeenCalledTimes(2);
    expect(revoke).toHaveBeenNthCalledWith(1, first);
    expect(revoke).toHaveBeenNthCalledWith(2, second);
  });
});
