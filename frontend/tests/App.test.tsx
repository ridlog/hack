import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import App from "../src/App";

it("renders the record view initially", () => {
  render(<App />);
  expect(screen.getByText(/面试表达教练/)).toBeTruthy();
  expect(screen.getByText(/开口之前/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "开始录音" })).toBeTruthy();
});
