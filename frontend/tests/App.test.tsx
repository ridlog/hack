import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import App from "../src/App";
import { authMe, fetchHistory } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({
  authMe: vi.fn(),
  fetchSession: vi.fn(),
  fetchHistory: vi.fn(),
  login: vi.fn(),
  submitAudio: vi.fn(),
}));

const mockedAuth = vi.mocked(authMe);
const mockedFetchHistory = vi.mocked(fetchHistory);

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
  mockedFetchHistory.mockResolvedValue({ retention_days: 14, sessions: [] });
});

afterEach(cleanup);

it("未认证时只渲染登录页，不出现录音入口与导航出口", async () => {
  mockedAuth.mockResolvedValue({ beta_required: true, authed: false });
  render(<App />);
  await waitFor(() => expect(screen.getByText(/elo private beta/)).toBeTruthy());
  expect(screen.queryByRole("button", { name: "Start recording" })).toBeNull();
  expect(screen.queryByRole("button", { name: "New practice" })).toBeNull();
});

it("认证通过才渲染录音页", async () => {
  mockedAuth.mockResolvedValue({ beta_required: false, authed: true });
  render(<App />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Start recording" })).toBeTruthy());
});

it("认证后可以进入历史页", async () => {
  mockedAuth.mockResolvedValue({ beta_required: false, authed: true });
  render(<App />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Practice history" })).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Practice history" }));
  await waitFor(() => expect(screen.getByText("Every practice counts.")).toBeTruthy());
});

it("认证检查失败时安全兜底到登录页", async () => {
  mockedAuth.mockRejectedValue(new Error("network"));
  render(<App />);
  await waitFor(() => expect(screen.getByText(/elo private beta/)).toBeTruthy());
  expect(screen.queryByRole("button", { name: "New practice" })).toBeNull();
});
