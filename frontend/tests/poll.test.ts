import { describe, expect, it } from "vitest";

import { pollUntil } from "../src/lib/poll";

describe("pollUntil", () => {
  it("stops when predicate passes and returns last value", async () => {
    const values = [{ done: false }, { done: false }, { done: true }];
    let i = 0;
    const sleeps: number[] = [];
    const result = await pollUntil(
      async () => values[i++],
      (v) => v.done,
      { intervalMs: 10, maxTries: 5, sleep: (ms) => { sleeps.push(ms); } },
    );
    expect(result?.done).toBe(true);
    expect(sleeps).toEqual([10, 10]);
  });

  it("gives up after maxTries and returns last polled value", async () => {
    let calls = 0;
    const result = await pollUntil(
      async () => ({ done: false, n: ++calls }),
      (v) => v.done,
      { intervalMs: 5, maxTries: 3, sleep: () => {} },
    );
    expect(result?.n).toBe(3);
  });

  it("aborts when cancelled signal fires", async () => {
    let calls = 0;
    let cancelled = false;
    const result = await pollUntil(
      async () => {
        calls += 1;
        if (calls === 2) cancelled = true;
        return { done: false };
      },
      (v) => v.done,
      { intervalMs: 5, maxTries: 10, sleep: () => {}, isCancelled: () => cancelled },
    );
    expect(calls).toBe(2);
    expect(result).toBeNull();
  });
});
