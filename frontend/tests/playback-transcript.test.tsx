import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TranscriptList from "../src/components/TranscriptList";
import ReviewView from "../src/components/ReviewView";
import type { SentenceT, SessionT } from "../src/lib/api";

const sentences: SentenceT[] = [
  { index: 0, start: 1, end: 3, text: "First sentence.", words: [{ text: "First sentence.", start: 1, end: 3 }] },
  { index: 1, start: 3, end: 6, text: "Second sentence.", words: [{ text: "Second sentence.", start: 3, end: 6 }] },
  { index: 2, start: 5.9, end: 8, text: "Third sentence.", words: [{ text: "Third sentence.", start: 5.9, end: 8 }] },
];
const session = {
  id: "playback", created_at: "2026-10-17T08:00:00Z", question: "A project update", scenario: "speech",
  audio_url: "/test.wav", sentences, moments: [], coach_pending: false,
  stats: { duration_s: 9, word_count: 6, sentence_count: 3, net_wpm: 120, filler_count: 0,
    weak_filler_count: 0, pause_count: 0, pause_total_s: 0, repeat_count: 0, top_openers: {} },
  coach: { source: "heuristic", summary_zh: [], strengths: [], growth_areas: [], follow_ups: [] },
} as unknown as SessionT;
afterEach(cleanup);

it("highlights exactly one sentence at boundaries and overlaps, and none in silence", () => {
  const props = { sentences, moments: [], onSeek: vi.fn() };
  const view = render(<TranscriptList {...props} currentTime={3} />);
  expect(view.container.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
  expect(view.container.querySelector('[aria-current="true"]')?.textContent).toContain("Second sentence.");
  view.rerender(<TranscriptList {...props} currentTime={5.95} />);
  expect(view.container.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
  expect(view.container.querySelector('[aria-current="true"]')?.textContent).toContain("Third sentence.");
  view.rerender(<TranscriptList {...props} currentTime={0} />);
  expect(view.container.querySelector('[aria-current="true"]')).toBeNull();
  view.rerender(<TranscriptList {...props} currentTime={9} />);
  expect(view.container.querySelector('[aria-current="true"]')).toBeNull();
});

it("synchronizes transcript with playback, seeking and slider scrubbing", () => {
  const view = render(<ReviewView session={session} onRetake={vi.fn()} />);
  const audio = view.container.querySelector('audio')!;
  audio.currentTime = 2;
  fireEvent.timeUpdate(audio);
  expect(view.container.querySelector('[aria-current="true"]')?.textContent).toContain("First sentence.");
  audio.currentTime = 4;
  fireEvent.seeked(audio);
  expect(view.container.querySelector('[aria-current="true"]')?.textContent).toContain("Second sentence.");
  fireEvent.change(screen.getByRole('slider', { name: 'Playback position' }), { target: { value: '7' } });
  expect(audio.currentTime).toBe(7);
  expect(view.container.querySelector('[aria-current="true"]')?.textContent).toContain("Third sentence.");
});

it("uses the actual audio duration when legacy analysis ends before the audio", () => {
  const view = render(<ReviewView session={session} onRetake={vi.fn()} />);
  const audio = view.container.querySelector('audio')!;
  Object.defineProperty(audio, 'duration', { configurable: true, value: 12 });
  fireEvent.loadedMetadata(audio);
  expect(screen.getByRole('slider', { name: 'Playback position' }).getAttribute('max')).toBe('12');
});
