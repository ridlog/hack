import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

import { blobToWavBlob } from "../lib/audio";
import { submitAudio } from "../lib/api";
import type { ScenarioT, SessionT } from "../lib/api";

const BARS = 24;

export default function RecordView(props: {
  initialQuestion?: string;
  onQuestionChange?: (q: string) => void;
  onProcessing: () => void;
  onReady: (session: SessionT) => void;
}) {
  const [question, setQuestion] = useState(props.initialQuestion ?? "Please introduce yourself briefly.");
  const [scenario, setScenario] = useState<ScenarioT>("interview");
  const updateQuestion = (q: string) => {
    setQuestion(q);
    props.onQuestionChange?.(q);
  };
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(new Array(BARS).fill(0));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      clearInterval(timerRef.current!);
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      void ctxRef.current?.close();
    },
    [],
  );

  const start = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
      setRecording(true);
    } catch {
      setError("无法访问麦克风，请检查浏览器权限后重试。");
    }
  };

  const stop = () => {
    setRecording(false);
    clearInterval(timerRef.current!);
    cancelAnimationFrame(rafRef.current);
    recorderRef.current?.stop();
  };

  const finish = async (blob: Blob, stream: MediaStream) => {
    stream.getTracks().forEach((t) => t.stop());
    void ctxRef.current?.close();
    if (blob.size < 2000) {
      setError("录音太短，请重新录制（说满 15 秒以上效果最好）。");
      return;
    }
    await submit(blob);
  };

  const submit = async (wav: Blob) => {
    setBusy(true);
    props.onProcessing();
    try {
      const session = await submitAudio(wav, question.trim() || "Please introduce yourself briefly.", scenario);
      props.onReady(session);
    } catch (e) {
      setError(e instanceof Error ? e.message : "分析失败，请重试。");
      setBusy(false);
    }
  };

  const onUpload = async (file: File) => {
    setError("");
    try {
      await submit(await blobToWavBlob(file));
    } catch {
      setError("该音频文件无法解码，请换 WAV/MP3/M4A 再试。");
    }
  };

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(Math.floor(elapsed % 60)).padStart(2, "0");

  return (
    <div className="record">
      <motion.div
        className="record-card"
        initial={{ y: 22, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
      >
        <h1>开口之前，先想清楚怎么说</h1>
        <p className="muted">
          录下你的英文回答，elo 会标出填充词、停顿与重复，并给出可以立刻替换的说法。
        </p>

        <label className="field-label">这次练什么场景</label>
        <div className="scenario-toggle" role="radiogroup" aria-label="练习场景">
          {(
            [
              { id: "interview", title: "面试演练", desc: "答其所问 · STAR · 简洁" },
              { id: "speech", title: "演讲舞台", desc: "钩子 · 排比 · 修辞停顿" },
            ] as const
          ).map((s) => (
            <motion.button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={scenario === s.id}
              className={`scenario-chip ${scenario === s.id ? "active" : ""}`}
              onClick={() => setScenario(s.id)}
              disabled={recording || busy}
              whileTap={{ scale: 0.96 }}
            >
              <span className="scenario-title">{s.title}</span>
              <span className="scenario-desc">{s.desc}</span>
            </motion.button>
          ))}
        </div>

        <label className="field-label">这道题在问什么</label>
        <input
          className="question-input"
          value={question}
          onChange={(e) => updateQuestion(e.target.value)}
          placeholder="例如：Please introduce yourself briefly."
          disabled={recording || busy}
        />

        <div className={`mic-zone ${recording ? "is-recording" : ""}`}>
          <motion.button
            className={`mic-btn ${recording ? "recording" : ""}`}
            onClick={recording ? stop : start}
            disabled={busy}
            aria-label={recording ? "停止录音" : "开始录音"}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: "spring", stiffness: 400, damping: 18 }}
          >
            {recording ? <span className="mic-stop" /> : <MicIcon />}
          </motion.button>
          <div className="timer">{mm}:{ss}</div>
          <div className="meter" aria-hidden>
            {levels.map((v, i) => (
              <i key={i} style={{ height: `${6 + v * 42}px` }} />
            ))}
          </div>
        </div>

        <p className="muted small">
          {recording ? "正在聆听…说完点停止" : "点击麦克风开始 · 建议练习 30–90 秒"}　|　
          <label className="file-link">
            或上传已有录音
            <input
              type="file"
              accept="audio/*"
              style={{ display: "none" }}
              disabled={recording || busy}
              onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])}
            />
          </label>
        </p>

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
