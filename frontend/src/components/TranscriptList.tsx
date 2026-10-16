import { useEffect, useRef } from "react";
import { motion } from "framer-motion";

import { buildTokenSegments } from "../lib/highlight";
import type { MomentT, SentenceT } from "../lib/api";

export default function TranscriptList(props: {
  sentences: SentenceT[];
  moments: MomentT[];
  currentTime: number;
  onSeek: (t: number) => void;
}) {
  const activeRowRef = useRef<HTMLDivElement>(null);
  // Choose the latest-starting sentence containing the playhead. No padded windows:
  // adjacent or overlapping timestamps must never highlight two sentences.
  const activeSentence = props.sentences.reduce<SentenceT | null>((active, sentence) =>
    props.currentTime >= sentence.start && props.currentTime < sentence.end &&
      (!active || sentence.start >= active.start) ? sentence : active, null);
  useEffect(() => {
    const row = activeRowRef.current;
    const viewport = row?.closest(".transcript-scroll");
    if (!row || !viewport) return;
    const bounds = row.getBoundingClientRect();
    const frame = viewport.getBoundingClientRect();
    if (bounds.top < frame.top || bounds.bottom > frame.bottom) {
      // Scroll only the transcript, so playback never pulls the page away from coaching.
      viewport.scrollTop += bounds.top - frame.top - viewport.clientHeight / 2 + bounds.height / 2;
    }
  }, [activeSentence?.index]);

  const pausesBefore = new Map<number, MomentT>();
  for (const m of props.moments) {
    if (m.type !== "pause" || m.sentence_index == null) continue;
    const prev = pausesBefore.get(m.sentence_index);
    if (!prev || (m.duration ?? 0) > (prev.duration ?? 0)) pausesBefore.set(m.sentence_index, m);
  }

  return (
    <div className="panel transcript">
      <h2 className="panel-title">Transcript</h2>
      <div className="transcript-scroll" role="region" aria-label="Transcript sentences" tabIndex={0}>
      {props.sentences.map((s, idx) => {
        const pause = pausesBefore.get(s.index);
        const active = activeSentence?.index === s.index;
        return (
          <motion.div
            key={s.index}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(0.5, idx * 0.04), duration: 0.3, ease: "easeOut" }}
          >
            {pause && (
              <button className="pause-chip" onClick={() => props.onSeek(Math.max(0, pause.start - 0.3))}>
                Pause · {(pause.duration ?? pause.end - pause.start).toFixed(1)}s
              </button>
            )}
            <div className={`sentence ${active ? "active" : ""}`} ref={active ? activeRowRef : undefined} aria-current={active ? "true" : undefined}>
              <button className="time-chip mono" onClick={() => props.onSeek(s.start)}>
                {s.start.toFixed(1)}s
              </button>
              <p className="tokens">
                {buildTokenSegments(s.words.map((w) => w.text), props.moments, s.index).map((seg, i) =>
                  seg.kind === "plain" ? (
                    <span key={i}>{seg.text} </span>
                  ) : (
                    <span key={i} className={`mark mark-${seg.kind}`} title={seg.kind === "filler" ? "Filler" : seg.kind === "weak" ? "Weak word" : "Repetition"}>
                      {seg.text}{" "}
                    </span>
                  ),
                )}
              </p>
            </div>
          </motion.div>
        );
      })}
      </div>
      {props.sentences.length === 0 && <p className="muted">No speech detected.</p>}
    </div>
  );
}
