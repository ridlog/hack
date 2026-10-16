import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import RecordView from "../src/components/RecordView";
import { createFaceLandmarker } from "../src/lib/camera";
vi.mock("../src/lib/camera", () => ({ GazeCollector: vi.fn(() => ({begin: vi.fn()})), createFaceLandmarker: vi.fn(), detectToSample: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("offers a concise English practice workspace without the marketing guide", () => {
  render(<RecordView onProcessing={vi.fn()} onReady={vi.fn()} />);
  expect(screen.getByRole('heading', {name:'Start a practice'})).toBeTruthy();
  expect(screen.getByRole('button', {name:'Start recording'})).toBeTruthy();
  expect(screen.getByLabelText('Topic')).toBeTruthy();
  expect(screen.queryByLabelText('练习指南')).toBeNull();
  expect(screen.queryByText('YOUR ENGLISH SPEAKING STUDIO')).toBeNull();
});

it("shows the camera above the topic as soon as permission arrives, even while analysis loads", async () => {
  const stop = vi.fn();
  Object.defineProperty(navigator, 'mediaDevices', {configurable:true,value:{getUserMedia:vi.fn().mockResolvedValue({getTracks:()=>[{stop}]})}});
  vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined);
  vi.mocked(createFaceLandmarker).mockReturnValue(new Promise(()=>{}));
  const view = render(<RecordView onProcessing={vi.fn()} onReady={vi.fn()} />);
  await act(async()=>{fireEvent.click(screen.getByRole('button', {name:'Enable camera'}));});
  const video = view.container.querySelector('video')!;
  expect(video).toBeTruthy();
  expect(video.compareDocumentPosition(screen.getByLabelText('Topic')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole('button',{name:'Loading camera analysis…'}).hasAttribute('disabled')).toBe(true);
  view.unmount();
  expect(stop).toHaveBeenCalled();
});
