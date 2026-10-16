import { useState } from "react";
import type { RefObject } from "react";
import { motion } from "framer-motion";

import type { CoachT, GrowthCardT, SentenceT, StrengthCardT } from "../lib/api";
import SentencePractice from "./SentencePractice";

const sectionV = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 300, damping: 26 } },
};
const cardV = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 320, damping: 26 } },
};

export default function CoachReport(props: {
  coach: CoachT;
  scenario: "interview" | "speech";
  onSeek: (t: number) => void;
  sentences: SentenceT[];
  audioUrl: string;
  mainAudioRef: RefObject<HTMLAudioElement>;
}) {
  const { coach } = props;
  const [activePractice, setActivePractice] = useState<number | null>(null);
  return (
    <motion.div
      className="coach"
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.09, delayChildren: 0.15 } } }}
    >
      <motion.section className="panel" variants={sectionV}>
        <div className="panel-title num">00 · Summary</div>
        <ul className="summary">
          {coach.summary_zh.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </motion.section>

      <motion.section className="panel" variants={sectionV}>
        <div className="panel-title num">01 · Strengths</div>
        {coach.strengths.length === 0 && <p className="muted">Focus on delivering your ideas clearly from start to finish.</p>}
        {coach.strengths.map((c, i) => (
          <motion.div key={i} variants={cardV}>
            <Strength card={c} onSeek={props.onSeek} />
          </motion.div>
        ))}
      </motion.section>

      <motion.section className="panel" variants={sectionV}>
        <div className="panel-title num">02 · Next steps</div>
        {coach.growth_areas.length === 0 && <p className="muted">No clear issues detected.</p>}
        {coach.growth_areas.map((c, i) => (
          <motion.div key={i} variants={cardV}>
            <Growth
              card={c}
              onSeek={props.onSeek}
              sentences={props.sentences}
              audioUrl={props.audioUrl}
              mainAudioRef={props.mainAudioRef}
              practiceOpen={activePractice === i}
              onPracticeOpenChange={(open) =>
                setActivePractice((current) => (open ? i : current === i ? null : current))
              }
            />
          </motion.div>
        ))}
      </motion.section>

      <motion.section className="panel" variants={sectionV}>
        <div className="panel-title num">03 · Follow-up practice</div>
        <p className="muted small">{props.scenario === "speech" ? "Your audience might ask:" : "Your interviewer might ask:"}</p>
        <ol className="followups">
          {coach.follow_ups.map((q, i) => (
            <li key={i}>{q}</li>
          ))}
        </ol>
      </motion.section>
    </motion.div>
  );
}

function TimeChip({ t, onSeek }: { t: number | null; onSeek: (t: number) => void }) {
  if (t == null) return null;
  return (
    <button className="time-chip mono" onClick={() => onSeek(Math.max(0, t - 0.3))} title="Replay this sentence">
      {t.toFixed(1)}s ▸
    </button>
  );
}

function Strength({ card, onSeek }: { card: StrengthCardT; onSeek: (t: number) => void }) {
  return (
    <div className="card strength">
      {card.quote_en && (
        <div className="quote-row">
          <blockquote>“{card.quote_en}”</blockquote>
          <TimeChip t={card.quote_time} onSeek={onSeek} />
        </div>
      )}
      <p className="why">{card.why_zh}</p>
    </div>
  );
}

function Growth({
  card,
  onSeek,
  sentences,
  audioUrl,
  mainAudioRef,
  practiceOpen,
  onPracticeOpenChange,
}: {
  card: GrowthCardT;
  onSeek: (t: number) => void;
  sentences: SentenceT[];
  audioUrl: string;
  mainAudioRef: RefObject<HTMLAudioElement>;
  practiceOpen: boolean;
  onPracticeOpenChange: (open: boolean) => void;
}) {
  return (
    <div className="card growth">
      {card.quote_en && (
        <div className="quote-row">
          <blockquote>“{card.quote_en}”</blockquote>
          <TimeChip t={card.quote_time} onSeek={onSeek} />
        </div>
      )}
      <p className="why">{card.why_zh}</p>
      {(card.fix_en || card.fix_zh) && (
        <div className="fix">
          <div className="fix-label">✎ Try saying it this way</div>
          {card.fix_en && <p className="fix-en">{card.fix_en}</p>}
          {card.fix_zh && <p className="fix-zh muted">{card.fix_zh}</p>}
          {card.fix_en && (
            <SentencePractice
              card={card}
              sentences={sentences}
              audioUrl={audioUrl}
              mainAudioRef={mainAudioRef}
              open={practiceOpen}
              onOpenChange={onPracticeOpenChange}
            />
          )}
        </div>
      )}
    </div>
  );
}
