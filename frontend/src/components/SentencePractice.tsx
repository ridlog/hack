import { useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";

import type { GrowthCardT, SentenceT } from "../lib/api";
import { buildOriginalClip, createObjectUrlStore, pickEnglishVoice } from "../lib/practice";

type Playing = "original" | "demo" | "retake" | null;
type RecorderState = "idle" | "requesting" | "recording";

interface Props {
  card: GrowthCardT;
  sentences: SentenceT[];
  audioUrl: string;
  mainAudioRef: RefObject<HTMLAudioElement>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const MAX_RECORDING_SECONDS = 30;

export default function SentencePractice({ card, sentences, audioUrl, mainAudioRef, open, onOpenChange }: Props) {
  const [playing, setPlaying] = useState<Playing>(null);
  const [recorderState, setRecorderState] = useState<RecorderState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [retakeUrl, setRetakeUrl] = useState<string | null>(null);
  const [message, setMessage] = useState("Listen to the model, then record your take.");
  const [error, setError] = useState<string | null>(null);
  const clip = useMemo(() => buildOriginalClip(sentences, card.quote_en, card.quote_time), [sentences, card]);
  const panelRef = useRef<HTMLDivElement>(null);
  const originalRef = useRef<HTMLAudioElement>(null);
  const retakeRef = useRef<HTMLAudioElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const objectUrlsRef = useRef(createObjectUrlStore());
  const recordTimerRef = useRef<number | null>(null);
  const gumTimerRef = useRef<number | null>(null);
  const sessionRef = useRef(0);
  const mountedRef = useRef(true);
  const openRef = useRef(open);
  const previousOpenRef = useRef(open);
  const playbackRef = useRef(0);
  const speechTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanup(false);
    };
  }, []);

  useEffect(() => {
    openRef.current = open;
    if (!open) {
      if (previousOpenRef.current) cleanup();
      previousOpenRef.current = open;
      return;
    }
    previousOpenRef.current = open;
    mainAudioRef.current?.pause();
    panelRef.current?.focus();
    const mainAudio = mainAudioRef.current;
    const closeOnMainPlay = () => {
      onOpenChange(false);
      cleanup();
    };
    if (typeof mainAudio?.addEventListener === "function") {
      mainAudio.addEventListener("play", closeOnMainPlay);
    }
    void playDemo();
    return () => {
      if (typeof mainAudio?.removeEventListener === "function") {
        mainAudio.removeEventListener("play", closeOnMainPlay);
      }
      stopAllPlayback();
    };
  }, [open]);

  useEffect(() => {
    if (!open || recorderState !== "recording") return;
    if (elapsed >= MAX_RECORDING_SECONDS) stopRecording();
  }, [elapsed, open, recorderState]);

  const closePanel = () => {
    onOpenChange(false);
    cleanup();
  };

  const openPanel = () => {
    setError(null);
    setMessage("Listen to the model, then record your take.");
    onOpenChange(true);
  };

  async function playDemo() {
    const session = sessionRef.current;
    stopAllPlayback();
    const playback = playbackRef.current;
    pauseMainAudio();
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      setError("This browser does not support local English speech.");
      return;
    }
    const voice = await waitForEnglishVoice(synth);
    if (!mountedRef.current || !openRef.current || sessionRef.current !== session || playbackRef.current !== playback) return;
    if (!voice) {
      setError("No local English voice is available.");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(card.fix_en ?? "");
    utterance.lang = voice.lang || "en-US";
    utterance.voice = voice;
    utterance.rate = 0.96;
    let started = false;
    const watchdog = window.setTimeout(() => {
      if (!started && mountedRef.current && openRef.current && sessionRef.current === session && playbackRef.current === playback) {
        synth.cancel();
        setPlaying(null);
        setError("The model audio did not start. Please try again.");
      }
    }, 2500);
    speechTimerRef.current = watchdog;
    utterance.onstart = () => {
      if (!mountedRef.current || !openRef.current || sessionRef.current !== session || playbackRef.current !== playback) return;
      started = true;
      window.clearTimeout(watchdog);
      speechTimerRef.current = window.setTimeout(() => {
        if (playbackRef.current !== playback) return;
        stopAllPlayback();
        setError("Model audio timed out. Please try again.");
      }, 30000);
      setPlaying("demo");
      setMessage("Listen to the model, then record your own version.");
    };
    utterance.onend = () => {
      if (!mountedRef.current || !openRef.current || sessionRef.current !== session || playbackRef.current !== playback) return;
      if (speechTimerRef.current != null) window.clearTimeout(speechTimerRef.current);
      setPlaying(null);
    };
    utterance.onerror = () => {
      if (!mountedRef.current || !openRef.current || sessionRef.current !== session || playbackRef.current !== playback) return;
      if (speechTimerRef.current != null) window.clearTimeout(speechTimerRef.current);
      setPlaying(null);
      setError("Model audio failed. Select Model to try again.");
    };
    try { synth.speak(utterance); }
    catch { stopAllPlayback(); setError("Model audio is unavailable. Please try again."); }
  }

  async function startRecording() {
    stopAllPlayback();
    pauseMainAudio();
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError("This browser does not support sentence recording.");
      return;
    }

    const session = ++sessionRef.current;
    setRecorderState("requesting");
    setElapsed(0);
    setMessage("Waiting for microphone permission…");
    gumTimerRef.current = window.setTimeout(() => {
      if (sessionRef.current !== session) return;
      sessionRef.current++;
      setRecorderState("idle");
      setError("The microphone did not respond. Dismiss the permission prompt and try again.");
    }, 15000);

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current || !openRef.current || sessionRef.current !== session) {
        stopStream(stream);
        return;
      }
      clearGumTimer();
      streamRef.current = stream;
      chunksRef.current = [];
      let recorder: MediaRecorder;
      try {
        const options = recorderOptions();
        recorder = options ? new MediaRecorder(stream, options) : new MediaRecorder(stream);
      } catch (err) {
        stopStream(stream);
        streamRef.current = null;
        throw err;
      }
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        setError("Recording failed to start. Check that your microphone is available.");
        stopRecording();
      };
      recorder.onstop = () => {
        clearRecordTimer();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        chunksRef.current = [];
        stopStream(stream);
        streamRef.current = null;
        if (blob.size > 0 && mountedRef.current && openRef.current && sessionRef.current === session) {
          objectUrlsRef.current.clear();
          const url = objectUrlsRef.current.add(blob);
          setRetakeUrl(url);
          setMessage("Take recorded. Listen to your version.");
        }
        if (mountedRef.current && openRef.current && sessionRef.current === session) {
          setRecorderState("idle");
          setElapsed(0);
        }
      };
      recorder.start();
      setRecorderState("recording");
      setMessage("Recording your take, up to 30 seconds.");
      recordTimerRef.current = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    } catch (err) {
      if (!mountedRef.current || !openRef.current || sessionRef.current !== session) { stopStream(stream); return; }
      clearGumTimer();
      stopStream(stream);
      streamRef.current = null;
      setRecorderState("idle");
      setElapsed(0);
      setError(microphoneErrorMessage(err));
    }
  }

  function stopRecording() {
    clearRecordTimer();
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
      return;
    }
    stopStream(streamRef.current);
    streamRef.current = null;
    setRecorderState("idle");
    setElapsed(0);
  }

  function clearRecordTimer() {
    if (recordTimerRef.current != null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  }

  function clearGumTimer() {
    if (gumTimerRef.current != null) {
      window.clearTimeout(gumTimerRef.current);
      gumTimerRef.current = null;
    }
  }

  function playOriginal() {
    if (!clip.ok) return;
    stopAllPlayback();
    pauseMainAudio();
    const audio = originalRef.current;
    if (!audio) return;
    audio.currentTime = clip.start;
    setPlaying("original");
    void audio.play().catch(() => {
      setPlaying(null);
      setError("Original audio failed to play.");
    });
  }

  function playRetake() {
    stopAllPlayback();
    pauseMainAudio();
    const audio = retakeRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setPlaying("retake");
    void audio.play().catch(() => {
      setPlaying(null);
      setError("Your take failed to play.");
    });
  }

  function pauseCurrent() {
    stopAllPlayback();
  }

  function stopAllPlayback() {
    playbackRef.current++;
    if (speechTimerRef.current != null) window.clearTimeout(speechTimerRef.current);
    window.speechSynthesis?.cancel();
    pauseAudio(originalRef.current);
    pauseAudio(retakeRef.current);
    setPlaying(null);
  }

  function releasePlayback() {
    playbackRef.current++;
    if (speechTimerRef.current != null) window.clearTimeout(speechTimerRef.current);
    window.speechSynthesis?.cancel();
    pauseAudio(originalRef.current);
    pauseAudio(retakeRef.current);
  }

  function pauseMainAudio() {
    mainAudioRef.current?.pause();
  }

  function cleanup(resetState = true) {
    sessionRef.current++;
    clearGumTimer();
    clearRecordTimer();
    if (resetState) stopAllPlayback();
    else releasePlayback();
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    recorderRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    chunksRef.current = [];
    objectUrlsRef.current.clear();
    if (resetState) {
      setRetakeUrl(null);
      setRecorderState("idle");
      setElapsed(0);
      setPlaying(null);
    }
  }

  const recording = recorderState === "recording";
  const requesting = recorderState === "requesting";
  const micBusy = recording || requesting;
  const originalDisabledReason = "reason" in clip ? clip.reason : null;

  return (
    <div className="sentence-practice">
      <button type="button" className="time-chip sentence-practice-entry" onClick={openPanel}>
        Practice this sentence
      </button>

      {open && (
        <div
          ref={panelRef}
          className="sentence-practice-panel"
          role="region"
          aria-label="Sentence practice"
          tabIndex={-1}
        >
          <div className="sentence-practice-head">
            <div>
              <div className="fix-label">Sentence practice</div>
            </div>
            <button type="button" className="time-chip" onClick={closePanel} aria-label="Close sentence practice">
              Dismiss
            </button>
          </div>

          <p className="muted small sentence-practice-message" role="status" aria-live="polite">
            {message}
          </p>
          {error && <div className="error sentence-practice-error">{error}</div>}
          {originalDisabledReason && <p className="muted small sentence-practice-original-note">{originalDisabledReason}</p>}

          <audio
            ref={originalRef}
            src={audioUrl}
            onTimeUpdate={(event) => {
              if (clip.ok && event.currentTarget.currentTime >= clip.end) stopAllPlayback();
            }}
            onEnded={() => setPlaying(null)}
          />
          {retakeUrl && <audio ref={retakeRef} src={retakeUrl} onEnded={() => setPlaying(null)} />}

          <div className="sentence-practice-actions">
            <PracticeButton
              label="Original"
              active={playing === "original"}
              disabled={!clip.ok || micBusy}
              onClick={playing === "original" ? pauseCurrent : playOriginal}
            />
            <PracticeButton
              label="Model"
              active={playing === "demo"}
              disabled={!card.fix_en || micBusy}
              onClick={playing === "demo" ? pauseCurrent : playDemo}
            />
            <PracticeButton
              label="Your take"
              active={playing === "retake"}
              disabled={!retakeUrl || micBusy}
              onClick={playing === "retake" ? pauseCurrent : playRetake}
            />
          </div>

          <button
            type="button"
            className={`btn sentence-practice-record ${recording ? "recording" : ""}`}
            onClick={recording ? stopRecording : startRecording}
            disabled={requesting}
          >
            {recording ? "Stop recording" : requesting ? "Waiting for permission…" : retakeUrl ? "Record again" : "Record a take"}
          </button>
          {recording && (
            <span className="mono small sentence-practice-timer" aria-live="polite">
              {elapsed}s / {MAX_RECORDING_SECONDS}s
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function PracticeButton({
  label,
  active,
  disabled,
  onClick,
}: {
  label: string;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="time-chip sentence-practice-play"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
    >
      {label} {active ? "Pause" : "Play"}
    </button>
  );
}

function pauseAudio(audio: HTMLAudioElement | null) {
  if (!audio) return;
  audio.pause();
}

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

function recorderOptions(): MediaRecorderOptions | undefined {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  const mimeType = candidates.find((type) => window.MediaRecorder.isTypeSupported?.(type));
  return mimeType ? { mimeType } : undefined;
}

function microphoneErrorMessage(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Microphone access was denied. Allow access and try again.";
  if (name === "NotFoundError") return "No microphone was found.";
  return "The microphone is unavailable. Check that another app is not using it.";
}

function waitForEnglishVoice(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice | null> {
  const existing = pickEnglishVoice(synth.getVoices());
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener("voiceschanged", done);
      window.clearTimeout(timer);
      resolve(pickEnglishVoice(synth.getVoices()));
    };
    const timer = window.setTimeout(done, 1200);
    synth.addEventListener("voiceschanged", done);
  });
}
