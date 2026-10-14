import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HistoryView from "../src/components/HistoryView";
import type { HistoryResponseT } from "../src/lib/api";

const okHistory: HistoryResponseT = {
  retention_days: 30,
  sessions: [
    {
      id: "old",
      created_at: "2026-09-29T10:00:00+08:00",
      question: "Open a presentation about climate action",
      scenario: "speech",
      duration_s: 80,
      metrics: { filler_rate: 9, note_ratio: 40, pitch_range: 2.5, net_wpm: 98 },
      crutch_counts: { actually: 2 },
    },
    {
      id: "mid",
      created_at: "2026-10-01T10:00:00+08:00",
      question: "Answer a follow-up question",
      scenario: "interview",
      duration_s: 64,
      metrics: { filler_rate: 7, note_ratio: null, pitch_range: 4.2, net_wpm: 122 },
      crutch_counts: { basically: 1 },
    },
    {
      id: "new",
      created_at: "2026-10-03T10:00:00+08:00",
      question: "Close the presentation with a clear ask",
      scenario: "speech",
      duration_s: 92,
      metrics: { filler_rate: 3, note_ratio: 12, pitch_range: 5.3, net_wpm: 116 },
      crutch_counts: { actually: 3 },
    },
  ],
};

const fetchMock = vi.fn();
const onOpenSession = vi.fn();
const onNewPractice = vi.fn();

function mockFetchOnce(response: HistoryResponseT, ok = true) {
  fetchMock.mockResolvedValueOnce({
    ok,
    status: ok ? 200 : 500,
    json: () => Promise.resolve(response),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-03T12:00:00+08:00"));
  Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetchMock });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderHistory() {
  return render(<HistoryView onOpenSession={onOpenSession} onNewPractice={onNewPractice} />);
}

describe("HistoryView", () => {
  it("keeps a stable loading skeleton while requesting history", () => {
    fetchMock.mockReturnValueOnce(new Promise(() => undefined));
    renderHistory();

    expect(screen.getByRole("status").textContent).toContain("正在加载练习历史");
    expect(screen.getAllByTestId("history-skeleton-row")).toHaveLength(3);
  });

  it("shows an error state with retry", async () => {
    mockFetchOnce({ sessions: [], retention_days: 30 }, false);
    mockFetchOnce(okHistory);
    renderHistory();

    expect(await screen.findByText("练习历史加载失败，请稍后重试。")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "重试" }));

    expect(await screen.findByText("Close the presentation with a clear ask")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows a concise empty state and starts a new practice", async () => {
    mockFetchOnce({ sessions: [], retention_days: 30 });
    renderHistory();

    expect(await screen.findByText("每一次练习，都算数。")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "开始新练习" }));
    expect(onNewPractice).toHaveBeenCalledTimes(1);
  });

  it("renders trend points, same-scenario change, weekly crutches, and deep-link buttons", async () => {
    mockFetchOnce(okHistory);
    renderHistory();

    expect(await screen.findByText("Close the presentation with a clear ask")).toBeTruthy();
    expect(screen.getByText("较上次演讲 -6.0 个百分点")).toBeTruthy();
    expect(screen.getByText("actually")).toBeTruthy();
    expect(screen.getByText("The key point is...")).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "净语速" }));
    expect(screen.getAllByText("116wpm").length).toBeGreaterThan(0);

    const chart = screen.getByLabelText("进步曲线");
    const point = within(chart).getByRole("button", { name: /Close the presentation/ });
    fireEvent.focus(point);
    expect(screen.getByRole("tooltip").textContent).toContain("Close the presentation");
    fireEvent.click(point);
    expect(onOpenSession).toHaveBeenCalledWith("new");

    fireEvent.click(within(screen.getByLabelText("全部练习")).getByRole("button", { name: /Open a presentation/ }));
    expect(onOpenSession).toHaveBeenCalledWith("old");

    fireEvent.click(screen.getAllByRole("button", { name: "看来源" })[0]);
    expect(onOpenSession).toHaveBeenCalled();
  });

  it("aborts the request when unmounted", async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise(() => undefined);
    });
    const view = renderHistory();

    await waitFor(() => expect(signal).toBeTruthy());
    view.unmount();

    expect(signal?.aborted).toBe(true);
  });
});
