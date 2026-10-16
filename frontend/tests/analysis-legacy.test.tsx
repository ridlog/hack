import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AnalysisPanel from "../src/components/AnalysisPanel";
import type { SessionT } from "../src/lib/api";

afterEach(cleanup);

it("renders legacy sessions without prosody or chart series as missing evidence", () => {
  const session = {
    stats: { duration_s: 10, word_count: 20, sentence_count: 1, net_wpm: 120,
      filler_count: 0, weak_filler_count: 0, top_openers: {} },
    moments: [], sentences: [],
  } as unknown as SessionT;
  render(<AnalysisPanel session={session} currentTime={0} onSeek={vi.fn()} />);
  expect(screen.getByText("Not enough evidence")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Vocal variety/ }));
  expect(screen.getByRole("img", { name: "Pitch contour" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Speaking pace/ }));
  expect(screen.getByText("Pace over time")).toBeTruthy();
});
