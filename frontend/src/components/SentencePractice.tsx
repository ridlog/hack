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
  const [message, setMessage] = useState("先听示范，再录一遍。");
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
    setMessage("先听示范，再录一遍。");
    onOpenChange(true);
  };

  async function playDemo() {
    const session = sessionRef.current;
    stopAllPlayback();
    const playback = playbackRef.current;
    pauseMainAudio();
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      setError("这个浏览器不支持本机英文示范语音。");
      return;
    }
    const voice = await waitForEnglishVoice(synth);
    if (!mountedRef.current || !openRef.current || sessionRef.current !== session || playbackRef.current !== playback) return;
    if (!voice) {
      setError("没有找到可用的英文示范语音。");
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
        setError("示范语音没有开始播放，可以稍后再试。");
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
        setError("示范语音播放超时，请再试一次。");
      }, 30000);
      setPlaying("demo");
      setMessage("听完示范后，录一遍自己的版本。");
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
      setError("示范语音播放失败，请再点一次示范。");
    };
    try { synth.speak(utterance); }
    catch { stopAllPlayback(); setError("示范语音暂时不可用，请再试一次。"); }
  }

  async function startRecording() {
    stopAllPlayback();
    pauseMainAudio();
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError("这个浏览器暂时不支持单句重录。");
      return;
    }

    const session = ++sessionRef.current;
    setRecorderState("requesting");
    setElapsed(0);
    setMessage("等待麦克风授权…");
    gumTimerRef.current = window.setTimeout(() => {
      if (sessionRef.current !== session) return;
      sessionRef.current++;
      setRecorderState("idle");
      setError("麦克风没有响应，请关闭权限弹窗后再试。");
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
        setError("录音启动失败，请确认麦克风没有被占用。");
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
          setMessage("录好了，听听这一次。");
        }
        if (mountedRef.current && openRef.current && sessionRef.current === session) {
          setRecorderState("idle");
          setElapsed(0);
        }
      };
      recorder.start();
      setRecorderState("recording");
      setMessage("正在录这一句，最长 30 秒。");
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
      setError("原句音频播放失败。");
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
      setError("重录音频播放失败。");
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
        跟读这句
      </button>

      {open && (
        <div
          ref={panelRef}
          className="sentence-practice-panel"
          role="region"
          aria-label="跟读练习"
          tabIndex={-1}
        >
          <div className="sentence-practice-head">
            <div>
              <div className="fix-label">跟读练习</div>
            </div>
            <button type="button" className="time-chip" onClick={closePanel} aria-label="关闭跟读练习">
              关闭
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
              label="原句"
              active={playing === "original"}
              disabled={!clip.ok || micBusy}
              onClick={playing === "original" ? pauseCurrent : playOriginal}
            />
            <PracticeButton
              label="示范"
              active={playing === "demo"}
              disabled={!card.fix_en || micBusy}
              onClick={playing === "demo" ? pauseCurrent : playDemo}
            />
            <PracticeButton
              label="重录"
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
            {recording ? "停止重录" : requesting ? "等待授权…" : retakeUrl ? "再录一次" : "开始重录"}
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
      {label} {active ? "暂停" : "播放"}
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
  if (name === "NotAllowedError" || name === "SecurityError") return "麦克风权限被拒绝，允许后可以再试。";
  if (name === "NotFoundError") return "没有找到可用的麦克风。";
  return "麦克风暂时不可用，请确认没有被其他应用占用。";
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
