import { useRef, useState } from "react";

import type { SessionT } from "../lib/api";
import { fmtTime } from "../lib/fmt";
import AnalysisPanel from "./AnalysisPanel";
import CoachReport from "./CoachReport";
import StatsStrip from "./StatsStrip";
import TimelineRibbon from "./TimelineRibbon";
import TranscriptList from "./TranscriptList";

export default function ReviewView({
  session,
  onRetake,
}: {
  session: SessionT;
  onRetake: (question: string) => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);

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
          <div className="review-question">{session.question}</div>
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
        <div className="panel-title">卡在哪里 · 点击刻度回放那一秒</div>
        <TimelineRibbon moments={session.moments} duration={duration} progress={time / duration} onSeek={seek} />
      </section>

      <div className="review-grid">
        <CoachReport coach={session.coach} onSeek={seek} />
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
