import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

import { blobToWavBlob } from "../lib/audio";
import { submitAudio } from "../lib/api";
import type { ScenarioT, SessionT } from "../lib/api";
import { GazeCollector, createFaceLandmarker, detectToSample } from "../lib/camera";
import type { FaceLandmarker } from "@mediapipe/tasks-vision";

const BARS = 24;

export default function RecordView(props: {
  initialQuestion?: string;
  onQuestionChange?: (q: string) => void;
  onProcessing: () => void;
  onReady: (session: SessionT) => void;
  onCaptureChange?: (active: boolean) => void;
  onError?: (message: string) => void;
}) {
  const [question, setQuestion] = useState(props.initialQuestion ?? "Tell us about your best project this semester.");
  const [scenario, setScenario] = useState<ScenarioT>("speech");
  const updateQuestion = (q: string) => {
    setQuestion(q);
    props.onQuestionChange?.(q);
  };
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(new Array(BARS).fill(0));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    props.onCaptureChange?.(recording || busy || requesting);
  }, [recording, busy, requesting, props.onCaptureChange]);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 摄像头（眼神与表情）：画面只在本机分析，仅 gaze 时序随音频上传
  const [camOn, setCamOn] = useState(false);
  const [camStatus, setCamStatus] = useState<"off" | "loading" | "ready" | "error">("off");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const collectorRef = useRef<GazeCollector | null>(null);
  const sampleTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSeriesRef = useRef<{ t: number; pitch: number; yaw: number; smile: number; face: boolean }[]>([]);

  useEffect(
    () => {
      mountedRef.current = true;
      return () => {
      mountedRef.current = false;
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      clearInterval(timerRef.current!);
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      void ctxRef.current?.close();
      if (sampleTimerRef.current) clearInterval(sampleTimerRef.current);
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      };
    },
    [],
  );

  const toggleCam = async () => {
    if (camOn) {
      setCamOn(false);
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      if (sampleTimerRef.current) clearInterval(sampleTimerRef.current);
      setCamStatus("off");
      return;
    }
    setCamStatus("loading");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640 } });
      if (!mountedRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      camStreamRef.current = stream;
      setCamOn(true); // 先渲染 video，流由下方 effect 挂载
      const landmarker = landmarkerRef.current ?? (await createFaceLandmarker());
      if (!mountedRef.current) { landmarker.close(); return; }
      landmarkerRef.current = landmarker;
      collectorRef.current = new GazeCollector();
      collectorRef.current.begin(performance.now());
      setCamStatus("ready");
    } catch {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      setCamOn(false);
      setCamStatus("error");
    }
  };

  // 流就绪后挂到 video 元素（元素随 camOn 渲染，需在渲染后绑定）
  useEffect(() => {
    const v = videoRef.current;
    if (v && camStreamRef.current && !v.srcObject) {
      v.srcObject = camStreamRef.current;
      void v.play().catch(() => {});
    }
  }, [camOn, camStatus]);

  const startSampling = () => {
    collectorRef.current = collectorRef.current ?? new GazeCollector();
    collectorRef.current.begin(performance.now());
    sampleTimerRef.current = setInterval(() => {
      const video = videoRef.current;
      const lm = landmarkerRef.current;
      const collector = collectorRef.current;
      if (!video || !lm || !collector || video.readyState < 2) return;
      try {
        const result = lm.detectForVideo(video, performance.now());
        const sample = detectToSample(result);
        if (sample) collector.add(sample.pitch, sample.yaw, sample.smile);
        else collector.addLost();
      } catch {
        collector.addLost();
      }
    }, 250);
  };

  const start = async () => {
    setError("");
    setRequesting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => void finish(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }), stream);
      recorderRef.current = recorder;
      recorder.start();

      const ctx = new AudioContext();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        setLevels((prev) => [...prev.slice(1), Math.min(1, rms * 4)]);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((e) => e + 0.1), 100);
      if (camOn && camStatus === "ready") startSampling();
      setRecording(true);
    } catch {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setError("Microphone access failed. Check your browser permissions.");
    } finally {
      if (mountedRef.current) setRequesting(false);
    }
  };

  const stop = () => {
    setBusy(true);
    setRecording(false);
    clearInterval(timerRef.current!);
    cancelAnimationFrame(rafRef.current);
    recorderRef.current?.stop();
    if (sampleTimerRef.current) {
      clearInterval(sampleTimerRef.current);
      sampleTimerRef.current = null;
      lastSeriesRef.current = collectorRef.current?.build(800) ?? [];
    }
  };

  const finish = async (blob: Blob, stream: MediaStream) => {
    stream.getTracks().forEach((t) => t.stop());
    void ctxRef.current?.close();
    if (blob.size < 2000) {
      setBusy(false);
      setError("Recording too short. Try speaking a little longer.");
      return;
    }
    try {
      // 现场录音是 webm/opus，与上传路径同样转成标准 WAV，后端才有稳定契约
      const wav = await blobToWavBlob(blob);
      if (!mountedRef.current) return;
      await submit(wav);
    } catch {
      if (!mountedRef.current) return;
      setBusy(false);
      setError("Could not process the recording. Please try again.");
    }
  };

  const submit = async (wav: Blob) => {
    setBusy(true);
    props.onProcessing();
    try {
      const session = await submitAudio(
        wav,
        question.trim() || "Tell us about your best project this semester.",
        scenario,
        camOn ? lastSeriesRef.current : undefined,
      );
      props.onReady(session);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Analysis failed. Please try again.";
      setError(message);
      props.onError?.(message);
      setBusy(false);
    }
  };

  const onUpload = async (file: File) => {
    setError("");
    setBusy(true);
    try {
      const wav = await blobToWavBlob(file);
      if (!mountedRef.current) return;
      await submit(wav);
    } catch {
      if (!mountedRef.current) return;
      setBusy(false);
      setError("Could not read this audio. Try a WAV, MP3 or M4A file.");
    }
  };

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(Math.floor(elapsed % 60)).padStart(2, "0");

  return (
    <div className="record practice-page">
      <motion.div
        className="record-card"
        initial={{ y: 22, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
      >
        <h1>Start a practice</h1>
        <p className="muted">Record your answer or upload audio to get feedback.</p>

        <div className="camera-stage">
          {camOn && (
            <motion.video
              ref={videoRef}
              className="cam-preview"
              aria-label="Camera preview"
              muted
              playsInline
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3 }}
            />
          )}
        </div>

        <label className="field-label">Scenario</label>
        <div className="scenario-toggle" role="radiogroup" aria-label="Practice scenario">
          {(
            [
              { id: "speech", title: "Presentation", desc: "" },
              { id: "interview", title: "Interview", desc: "" },
            ] as const
          ).map((s) => (
            <motion.button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={scenario === s.id}
              className={`scenario-chip ${scenario === s.id ? "active" : ""}`}
              onClick={() => setScenario(s.id)}
              disabled={recording || busy || requesting}
              whileTap={{ scale: 0.96 }}
            >
              <span className="scenario-title">{s.title}</span>
              {s.desc && <span className="scenario-desc">{s.desc}</span>}
            </motion.button>
          ))}
        </div>

        <label className="field-label" htmlFor="practice-topic">Topic</label>
        <input
          className="question-input"
          id="practice-topic"
          value={question}
          onChange={(e) => updateQuestion(e.target.value)}
          placeholder="e.g. Tell us about your best project this semester."
          disabled={recording || busy || requesting}
        />

        <div className={`mic-zone record-controls ${recording ? "is-recording" : ""}`}>
          <motion.button
            className={`mic-btn ${recording ? "recording" : ""}`}
            onClick={recording ? stop : start}
            disabled={busy || requesting}
            aria-label={recording ? "Stop recording" : "Start recording"}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: "spring", stiffness: 400, damping: 18 }}
          >
            {recording ? <span className="mic-stop" /> : <MicIcon />}
            <span>{recording ? "Stop recording" : "Start recording"}</span>
          </motion.button>
          <div className="timer">{mm}:{ss}</div>
          <div className="meter" aria-hidden>
            {levels.map((v, i) => (
              <i key={i} style={{ height: `${6 + v * 42}px` }} />
            ))}
          </div>
        </div>

        <p className="muted small" role="status">
          {recording ? "Recording…" : requesting ? "Waiting for microphone permission…" : ""}
        </p>

        <div className="record-secondary">
          <label className="file-link">
            Upload audio
            <input
              type="file"
              accept="audio/*"
              className="upload-input"
              disabled={recording || busy || requesting}
              onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])}
            />
          </label>

        <button
          type="button"
          className={`cam-toggle ${camOn ? "on" : ""}`}
          onClick={() => void toggleCam()}
          disabled={recording || busy || requesting || camStatus === "loading"}
        >
          {camStatus === "loading"
            ? "Loading camera analysis…"
            : camStatus === "error"
              ? "Retry camera"
              : camOn
                ? "Disable camera"
                : "Enable camera"}
        </button>
        </div>
        {camStatus === "error" && <p className="muted small" role="status">Camera unavailable. Continue with audio or retry.</p>}
        {camOn && <p className="muted small">Camera frames stay on your device.</p>}

        {error && <div className="error">{error}</div>}
      </motion.div>
    </div>
  );
}

function MicIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="9" y="2.5" width="6" height="12" rx="3" fill="currentColor" />
      <path
        d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
