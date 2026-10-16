import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "../src/App";
import { authMe, fetchSession } from "../src/lib/api";
import type { SessionT } from "../src/lib/api";
const capture = vi.hoisted(() => ({ ready: null as ((session: SessionT) => void) | null }));

vi.mock("../src/lib/api", () => ({ authMe: vi.fn(), fetchSession: vi.fn() }));
vi.mock("../src/components/RecordView", () => ({ default: ({ onCaptureChange, onProcessing, onReady }: { onCaptureChange?: (active: boolean) => void; onProcessing: () => void; onReady: (s: SessionT) => void }) => <><button onClick={() => onCaptureChange?.(true)}>开始测试录音</button><button onClick={() => { capture.ready = onReady; onProcessing(); }}>模拟提交</button></> }));
vi.mock("../src/components/HistoryView", () => ({ default: ({ onOpenSession }: { onOpenSession: (id: string) => void }) => <section><h1>历史测试页</h1><button onClick={() => onOpenSession("abc123")}>打开测试练习</button></section> }));
vi.mock("../src/components/ReviewView", () => ({ default: ({ session }: { session: SessionT }) => <h1>复盘 {session.id}</h1> }));
vi.mock("framer-motion", async () => {
  const React = await import("react");
  return { MotionConfig: ({ children }: { children: React.ReactNode }) => <>{children}</>, AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>, motion: { div: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, span: () => <span /> } };
});
beforeEach(() => { vi.clearAllMocks(); window.history.replaceState(null, "", "/"); vi.mocked(authMe).mockResolvedValue({ authed: true, beta_required: false }); });
afterEach(cleanup);
it("history navigation and a trend deep link render the correct session", async () => {
  vi.mocked(fetchSession).mockResolvedValue({ id: "abc123" } as SessionT);
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Practice history" }));
  expect(new URLSearchParams(window.location.search).get("view")).toBe("history");
  fireEvent.click(screen.getByRole("button", { name: "打开测试练习" }));
  await screen.findByRole("heading", { name: "复盘 abc123" });
  expect(new URLSearchParams(window.location.search).get("s")).toBe("abc123");
});
it("history deep link works after auth and browser back restores history", async () => {
  window.history.replaceState(null, "", "/?view=history");
  vi.mocked(fetchSession).mockResolvedValue({ id: "abc123" } as SessionT);
  render(<App />);
  await screen.findByRole("heading", { name: "历史测试页" });
  fireEvent.click(screen.getByRole("button", { name: "打开测试练习" }));
  await screen.findByRole("heading", { name: "复盘 abc123" });
  act(() => { window.history.replaceState(null, "", "/?view=history"); window.dispatchEvent(new PopStateEvent("popstate")); });
  await screen.findByRole("heading", { name: "历史测试页" });
});
it("a failed review load leaves a recoverable history page", async () => {
  vi.mocked(fetchSession).mockRejectedValue(new Error("Load failed (404)"));
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Practice history" }));
  fireEvent.click(screen.getByRole("button", { name: "打开测试练习" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("heading", { name: "历史测试页" })).toBeTruthy();
  expect(new URLSearchParams(window.location.search).get("view")).toBe("history");
});
it("leaving history cancels an in-flight review so it cannot steal the next screen", async () => {
  let resolve!: (s: SessionT) => void;
  vi.mocked(fetchSession).mockImplementation(() => new Promise((r) => { resolve = r; }));
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Practice history" }));
  fireEvent.click(screen.getByRole("button", { name: "打开测试练习" }));
  fireEvent.click(screen.getByRole("button", { name: "New practice" }));
  await act(async () => { resolve({ id: "abc123" } as SessionT); });
  expect(screen.queryByRole("heading", { name: "复盘 abc123" })).toBeNull();
  expect(screen.getByRole("button", { name: "开始测试录音" })).toBeTruthy();
});
it("capture prevents navigation away until microphone work ends", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "开始测试录音" }));
  await waitFor(() => expect((screen.getByRole("button", { name: "Practice history" }) as HTMLButtonElement).disabled).toBe(true));
});
it("browser back during analysis prevents the old upload from stealing history", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "模拟提交" }));
  act(() => { window.history.replaceState(null, "", "/?view=history"); window.dispatchEvent(new PopStateEvent("popstate")); });
  await screen.findByRole("heading", { name: "历史测试页" });
  act(() => capture.ready?.({ id: "obsolete" } as SessionT));
  expect(screen.queryByRole("heading", { name: "复盘 obsolete" })).toBeNull();
  expect(screen.getByRole("heading", { name: "历史测试页" })).toBeTruthy();
});
it("an old upload cannot steal the screen after a newer upload begins", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "模拟提交" }));
  const oldReady = capture.ready;
  act(() => { window.history.replaceState(null, "", "/"); window.dispatchEvent(new PopStateEvent("popstate")); });
  fireEvent.click(await screen.findByRole("button", { name: "模拟提交" }));
  const newReady = capture.ready;
  act(() => oldReady?.({ id: "old-upload" } as SessionT));
  expect(screen.queryByRole("heading", { name: "复盘 old-upload" })).toBeNull();
  act(() => newReady?.({ id: "new-upload" } as SessionT));
  await screen.findByRole("heading", { name: "复盘 new-upload" });
});
