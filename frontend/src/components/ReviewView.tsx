import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

import { fetchSession } from "../lib/api";
import type { SessionT } from "../lib/api";
import { pollUntil } from "../lib/poll";
import { fmtTime } from "../lib/fmt";
import AnalysisPanel from "./AnalysisPanel";
import CoachReport from "./CoachReport";
import StatsStrip from "./StatsStrip";
import TimelineRibbon from "./TimelineRibbon";
import TranscriptList from "./TranscriptList";

export default function ReviewView({
  session: initial,
  onRetake,
}: {
  session: SessionT;
  onRetake: (question: string) => void;
}) {
  const [session, setSession] = useState(initial);
  const [wasPending, setWasPending] = useState(initial.coach_pending);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);

  // 深度点评后台生成中：轮询替换（转写/时间轴/统计已即时可见）
  useEffect(() => {
    if (!session.coach_pending) return;
    let cancelled = false;
    void pollUntil(
      () => fetchSession(initial.id),
      (s) => !s.coach_pending,
      {
        intervalMs: 2500,
        maxTries: 40,
        isCancelled: () => cancelled,
      },
    ).then((s) => {
      if (s && !cancelled) {
        setSession(s);
        setWasPending(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [session.coach_pending, initial.id]);

  const seek = (t: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = t;
    setTime(t);
    void el.play();
  };

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  };

  const duration = session.stats.duration_s || 1;

  return (
    <div className="review">
      <audio
        ref={audioRef}
        src={session.audio_url}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />

      <div className="review-head">
        <div>
          <div className="review-question">
            <span className={`chip ${session.scenario === "speech" ? "chip-rose" : "chip-teal"}`}>
              {session.scenario === "speech" ? "演讲" : "问答演练"}
            </span>
            <span style={{ marginLeft: 10 }}>{session.question}</span>
          </div>
          <div className="muted small">
            {new Date(session.created_at).toLocaleString("zh-CN")} · 识别引擎 {session.asr_model} ·{" "}
            {session.stats.word_count} 词
          </div>
        </div>
        <div className="head-actions">
          <span className={`chip ${session.coach.source === "llm" ? "chip-teal" : "chip-amber"}`}>
            {session.coach.source === "llm" ? "LLM 深度点评" : "规则引擎点评"}
          </span>
          <button className="btn btn-retake" onClick={() => onRetake(session.question)}>
            ↻ 重答这题
          </button>
        </div>
      </div>

      <StatsStrip stats={session.stats} />

      <section className="panel">
        <div className="panel-title">卡在哪里</div>
        <TimelineRibbon moments={session.moments} duration={duration} progress={time / duration} onSeek={seek} />
      </section>

      <div className="review-grid">
        <div>
          {session.coach_pending && (
            <motion.div
              className="pending-banner"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
            >
              <span className="spinner-inline" aria-hidden />
              深度点评生成中，完成后自动替换。
            </motion.div>
          )}
          {wasPending && !session.coach_pending && session.coach.source === "heuristic" && (
            <div className="pending-banner warn">深度点评生成失败，以下为规则点评。</div>
          )}
          <CoachReport
            coach={session.coach}
            scenario={session.scenario}
            onSeek={seek}
            sentences={session.sentences}
            audioUrl={session.audio_url}
            mainAudioRef={audioRef}
          />
        </div>
        <div className="right-col">
          <AnalysisPanel session={session} currentTime={time} onSeek={seek} />
          <TranscriptList
            sentences={session.sentences}
            moments={session.moments}
            currentTime={time}
            onSeek={seek}
          />
        </div>
      </div>

      <div className="playbar">
        <button className="play-btn" onClick={toggle} aria-label={playing ? "暂停" : "播放"}>
          {playing ? "❚❚" : "▶"}
        </button>
        <span className="mono time-label">
          {fmt(time)} / {fmt(session.stats.duration_s)}
        </span>
        <input
          type="range"
          min={0}
          max={duration}
          step={0.1}
          value={Math.min(time, duration)}
          onChange={(e) => {
            const t = Number(e.target.value);
            if (audioRef.current) audioRef.current.currentTime = t;
            setTime(t);
          }}
        />
      </div>
    </div>
  );
}

function fmt(s: number): string {
  return fmtTime(s);
}
