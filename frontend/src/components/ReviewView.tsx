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
  const [duration, setDuration] = useState(initial.stats.duration_s || 1);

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


  return (
    <div className="review">
      <audio
        ref={audioRef}
        src={session.audio_url}
        onLoadedMetadata={(e) => {
          const seconds = e.currentTarget.duration;
          if (Number.isFinite(seconds) && seconds > 0) setDuration(seconds);
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onSeeking={(e) => setTime(e.currentTarget.currentTime)}
        onSeeked={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />

      <div className="review-head">
        <div>
          <div className="review-scenario">
            <span className={`chip ${session.scenario === "speech" ? "chip-rose" : "chip-teal"}`}>
              {session.scenario === "speech" ? "Presentation" : "Interview"}
            </span>
          </div>
          <h1 className="review-question">{session.question}</h1>
          <div className="muted small">
            {new Date(session.created_at).toLocaleString("en-US")} · {session.stats.word_count} words
          </div>
        </div>
        <div className="head-actions">
          <button className="btn btn-retake" onClick={() => onRetake(session.question)}>
            Practice again
          </button>
        </div>
      </div>

      <StatsStrip stats={session.stats} />

      <section className="panel">
        <h2 className="panel-title">Session timeline</h2>
        <TimelineRibbon moments={session.moments} duration={duration} progress={Math.min(1, time / duration)} onSeek={seek} />
      </section>

      <div className="review-workspace">
        <div className="review-transcript">
          <TranscriptList sentences={session.sentences} moments={session.moments} currentTime={time} onSeek={seek} />
        </div>
        <div className="review-analysis">
          <AnalysisPanel session={session} currentTime={time} onSeek={seek} />
        </div>
      </div>
      <div className="review-coaching">
        {session.coach_pending && (
          <motion.div className="pending-banner" role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <span className="spinner-inline" aria-hidden /> Preparing detailed feedback…
          </motion.div>
        )}
        {wasPending && !session.coach_pending && session.coach.source === "heuristic" && (
          <div className="pending-banner warn" role="status">Detailed feedback is unavailable. Showing delivery feedback.</div>
        )}
        <CoachReport coach={session.coach} scenario={session.scenario} onSeek={seek} sentences={session.sentences}
          audioUrl={session.audio_url} mainAudioRef={audioRef} />
      </div>

      <div className="playbar">
        <button className="play-btn" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          {playing ? "❚❚" : "▶"}
        </button>
        <span className="mono time-label">
          {fmt(time)} / {fmt(duration)}
        </span>
        <input
          type="range"
          aria-label="Playback position"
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
