import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GrowthCardT, SentenceT } from "../src/lib/api";
import CoachReport from "../src/components/CoachReport";
import { StrictMode } from "react";

const card: GrowthCardT = {
  quote_en: "I want to say this in a better way.",
  quote_time: 1,
  why_zh: "表达还可以更自然",
  fix_en: "I would put it this way.",
  fix_zh: "这样更自然。",
};

const sentences: SentenceT[] = [
  {
    index: 0,
    start: 0.8,
    end: 4,
    text: card.quote_en,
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

class FakeTrack {
  stopped = false;
  stop = vi.fn(() => {
    this.stopped = true;
  });
}

class FakeStream {
  tracks: FakeTrack[];
  constructor(tracks = [new FakeTrack()]) {
    this.tracks = tracks;
  }
  getTracks() {
    return this.tracks;
  }
}

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = vi.fn(() => true);
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  state = "inactive";
  start = vi.fn(() => {
    this.state = "recording";
  });
  stop = vi.fn(() => {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["take"], { type: "audio/webm" }) } as BlobEvent);
    this.onstop?.();
  });
  constructor(public stream: MediaStream) {
    FakeMediaRecorder.instances.push(this);
  }
}

let mainPlayHandler: EventListener | null = null;
const mainAudio = {
  pause: vi.fn(),
  paused: false,
  addEventListener: vi.fn((type: string, handler: EventListener) => {
    if (type === "play") mainPlayHandler = handler;
  }),
  removeEventListener: vi.fn((type: string, handler: EventListener) => {
    if (type === "play" && mainPlayHandler === handler) mainPlayHandler = null;
  }),
} as unknown as HTMLAudioElement;
const getUserMedia = vi.fn();
const speak = vi.fn((utterance: SpeechSynthesisUtterance) => {
  utterance.onstart?.({} as SpeechSynthesisEvent);
  utterance.onend?.({} as SpeechSynthesisEvent);
});
const cancel = vi.fn();
const getVoices = vi.fn(() => [{ lang: "en-US", localService: true } as SpeechSynthesisVoice]);
const createObjectURL = vi.fn(() => "blob:take");
const revokeObjectURL = vi.fn();

function renderReport(customCard = card) {
  return render(
    <StrictMode>
    <CoachReport
      coach={{ source: "llm", summary_zh: [], strengths: [], growth_areas: [customCard], follow_ups: [] }}
      scenario="speech"
      onSeek={vi.fn()}
      sentences={sentences}
      audioUrl="/audio.wav"
      mainAudioRef={{ current: mainAudio }}
    />
    </StrictMode>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mainPlayHandler = null;
  FakeMediaRecorder.instances = [];
  Object.defineProperty(window, "MediaRecorder", { configurable: true, value: FakeMediaRecorder });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: { speak, cancel, getVoices, addEventListener: vi.fn(), removeEventListener: vi.fn() },
  });
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    configurable: true,
    value: class {
      lang = "";
      voice: SpeechSynthesisVoice | null = null;
      rate = 1;
      onstart: ((event: SpeechSynthesisEvent) => void) | null = null;
      onend: ((event: SpeechSynthesisEvent) => void) | null = null;
      onerror: ((event: SpeechSynthesisErrorEvent) => void) | null = null;
      constructor(public text: string) {}
    },
  });
  Object.defineProperty(HTMLMediaElement.prototype, "pause", { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: vi.fn(() => Promise.resolve()) });
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
});

afterEach(() => {
  cleanup();
});

describe("Say-it-better practice panel", () => {
  it("opens from fix_en, pauses main review audio, and starts English TTS", async () => {
    renderReport();
    fireEvent.click(screen.getByRole("button", { name: "Practice this sentence" }));

    expect(mainAudio.pause).toHaveBeenCalled();
    await waitFor(() => expect(speak).toHaveBeenCalled());
    expect((speak.mock.calls[0][0] as SpeechSynthesisUtterance).text).toBe(card.fix_en);
    expect((screen.getByRole("button", { name: /Original/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows honest errors for microphone denial without locking the record button", async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));
    renderReport();
    fireEvent.click(screen.getByRole("button", { name: "Practice this sentence" }));
    fireEvent.click(screen.getByRole("button", { name: "Record a take" }));

    await waitFor(() => expect(screen.getByText("Microphone access was denied. Allow access and try again.")).toBeTruthy());
    expect((screen.getByRole("button", { name: "Record a take" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("records audio-only takes, replays the newest take, and revokes blobs on close", async () => {
    const track = new FakeTrack();
    getUserMedia.mockResolvedValueOnce(new FakeStream([track]));
    renderReport();
    fireEvent.click(screen.getByRole("button", { name: "Practice this sentence" }));
    fireEvent.click(screen.getByRole("button", { name: "Record a take" }));

    await waitFor(() => expect(getUserMedia).toHaveBeenCalledWith({ audio: true }));
    fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));

    await waitFor(() => expect((screen.getByRole("button", { name: /Your take/ }) as HTMLButtonElement).disabled).toBe(false));
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Close sentence practice" }));
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:take");
  });

  it("stops late microphone streams when the panel closes before permission resolves", async () => {
    const track = new FakeTrack();
    let resolveStream!: (stream: FakeStream) => void;
    getUserMedia.mockReturnValueOnce(new Promise((resolve) => {
      resolveStream = resolve;
    }));
    renderReport();
    fireEvent.click(screen.getByRole("button", { name: "Practice this sentence" }));
    fireEvent.click(screen.getByRole("button", { name: "Record a take" }));
    fireEvent.click(screen.getByRole("button", { name: "Close sentence practice" }));

    resolveStream(new FakeStream([track]));

    await waitFor(() => expect(track.stop).toHaveBeenCalledTimes(1));
    expect(FakeMediaRecorder.instances).toHaveLength(0);
  });

  it("closes practice playback when the main review audio starts", async () => {
    renderReport();
    fireEvent.click(screen.getByRole("button", { name: "Practice this sentence" }));

    await screen.findByRole("region", { name: "Sentence practice" });
    expect(mainPlayHandler).toBeTruthy();

    mainPlayHandler?.(new Event("play"));

    await waitFor(() => expect(screen.queryByRole("region", { name: "Sentence practice" })).toBeNull());
    expect(cancel).toHaveBeenCalled();
  });

  it("clears the retired take before reopening a tray", async () => {
    getUserMedia.mockResolvedValueOnce(new FakeStream());
    renderReport();
    fireEvent.click(screen.getByRole("button", { name: "Practice this sentence" }));
    fireEvent.click(screen.getByRole("button", { name: "Record a take" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop recording" }));
    expect(screen.getByText("Take recorded. Listen to your version.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close sentence practice" }));
    fireEvent.click(screen.getByRole("button", { name: "Practice this sentence" }));
    expect((screen.getByRole("button", { name: "Your take Play" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("never speaks if an English voice arrives after closing the tray", async () => {
    const ready: { current: EventListener | null } = { current: null };
    getVoices.mockReturnValueOnce([]);
    window.speechSynthesis.addEventListener = vi.fn((type, listener) => { if (type === "voiceschanged") ready.current = listener as EventListener; });
    renderReport();
    fireEvent.click(screen.getByRole("button", { name: "Practice this sentence" }));
    fireEvent.click(screen.getByRole("button", { name: "Close sentence practice" }));
    expect(ready.current).toBeTruthy();
    ready.current?.(new Event("voiceschanged"));
    await Promise.resolve();
    expect(speak).not.toHaveBeenCalled();
  });
});
