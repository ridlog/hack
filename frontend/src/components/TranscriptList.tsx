import { motion } from "framer-motion";

import { buildTokenSegments } from "../lib/highlight";
import type { MomentT, SentenceT } from "../lib/api";

export default function TranscriptList(props: {
  sentences: SentenceT[];
  moments: MomentT[];
  currentTime: number;
  onSeek: (t: number) => void;
}) {
  const pausesBefore = new Map<number, MomentT>();
  for (const m of props.moments) {
    if (m.type !== "pause" || m.sentence_index == null) continue;
    const prev = pausesBefore.get(m.sentence_index);
    if (!prev || (m.duration ?? 0) > (prev.duration ?? 0)) pausesBefore.set(m.sentence_index, m);
  }

  return (
    <div className="panel transcript">
      <div className="panel-title num">逐句转写 · 点时间回放</div>
      {props.sentences.map((s, idx) => {
        const pause = pausesBefore.get(s.index);
        const active = props.currentTime >= s.start - 0.2 && props.currentTime < s.end + 0.2;
        return (
          <motion.div
            key={s.index}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(0.5, idx * 0.04), duration: 0.3, ease: "easeOut" }}
          >
            {pause && (
              <button className="pause-chip" onClick={() => props.onSeek(Math.max(0, pause.start - 0.3))}>
                ⏸ {pause.detail} · 点我听这里卡住了
              </button>
            )}
            <div className={`sentence ${active ? "active" : ""}`}>
              <button className="time-chip mono" onClick={() => props.onSeek(s.start)}>
                {s.start.toFixed(1)}s
              </button>
              <p className="tokens">
                {buildTokenSegments(s.words.map((w) => w.text), props.moments, s.index).map((seg, i) =>
                  seg.kind === "plain" ? (
                    <span key={i}>{seg.text} </span>
                  ) : (
                    <span key={i} className={`mark mark-${seg.kind}`} title={seg.kind === "filler" ? "填充词" : seg.kind === "weak" ? "弱化词" : "重复"}>
                      {seg.text}{" "}
                    </span>
                  ),
                )}
              </p>
            </div>
          </motion.div>
        );
      })}
      {props.sentences.length === 0 && <p className="muted">没有识别到内容。</p>}
    </div>
  );
}
