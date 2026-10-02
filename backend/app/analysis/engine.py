"""分析引擎编排：切句 → 各检测器 → 事件归属句子 → 统计。"""

from __future__ import annotations

import bisect
from collections import Counter
from dataclasses import dataclass

from app.schemas import Moment, Sentence, Stats, Word

from app.analysis.disfluency import detect_fillers, detect_pauses, is_pure_filler, normalize_token
from app.analysis.rate import compute_rate, compute_rate_series
from app.analysis.repetition import (
    detect_crutch_words,
    detect_immediate_repeats,
    detect_opener_patterns,
)
from app.analysis.sentences import build_sentences

_PRONOUN_OPENERS = {"i", "it", "this", "that", "we", "they", "you", "he", "she", "my", "the", "a", "an"}


@dataclass
class AnalysisResult:
    sentences: list[Sentence]
    moments: list[Moment]
    stats: Stats
    rate_series: list[dict]


def _assign_sentence_index(sentences: list[Sentence], moment: Moment) -> int | None:
    starts = [s.start for s in sentences]
    idx = bisect.bisect_right(starts, moment.start) - 1
    if idx >= 0 and moment.start <= sentences[idx].end + 0.01:
        return sentences[idx].index
    return next((s.index for s in sentences if s.start >= moment.start), None)


def _top(counter: Counter, size: int = 3) -> dict[str, int]:
    return dict(sorted(counter.items(), key=lambda kv: (-kv[1], kv[0]))[:size])


def analyze(words: list[Word], scenario: str = "interview") -> AnalysisResult:
    sentences = build_sentences(words)
    filler_moments = detect_fillers(words)
    pause_moments = detect_pauses(words)
    repeat_moments = detect_immediate_repeats(words)
    # 演讲模式：句首重复可能是排比修辞、依赖词常是风格——规则层不报，交由 LLM 判断
    if scenario == "speech":
        # 修辞停顿是技巧：句末停顿仅超长（≥2.5s）才提醒，句中卡壳照报
        pause_moments = [
            p for p in pause_moments if (not p.at_boundary) or (p.duration or 0) >= 2.5
        ]
        opener_moments: list[Moment] = []
        crutch_moments: list[Moment] = []
    else:
        opener_moments = detect_opener_patterns(sentences)
        crutch_moments = detect_crutch_words(words)

    moments = filler_moments + pause_moments + repeat_moments + opener_moments + crutch_moments
    for m in moments:
        if m.sentence_index is None and sentences:
            m.sentence_index = _assign_sentence_index(sentences, m)
    moments.sort(key=lambda m: m.start)

    rate = compute_rate(words, pause_moments)

    crutch_counts: Counter = Counter()
    for m in filler_moments:
        if m.type == "weak" and " " not in m.detail:
            crutch_counts[m.detail] += 1

    opener_counts: Counter = Counter()
    if scenario != "speech":
        for s in sentences:
            if s.words:
                tok = normalize_token(s.words[0].text)
                if tok and not is_pure_filler(tok) and tok not in _PRONOUN_OPENERS:
                    opener_counts[tok] += 1

    stats = Stats(
        duration_s=rate["duration_s"],
        word_count=rate["word_count"],
        sentence_count=len(sentences),
        net_wpm=rate["net_wpm"],
        gross_wpm=rate["gross_wpm"],
        filler_count=sum(1 for m in filler_moments if m.type in ("filler", "elongation")),
        weak_filler_count=sum(1 for m in filler_moments if m.type == "weak"),
        pause_count=len(pause_moments),
        pause_total_s=round(sum(p.duration or 0.0 for p in pause_moments), 2),
        repeat_count=len(repeat_moments),
        top_crutch=_top(crutch_counts),
        top_openers=_top(opener_counts),
    )
    rate_series = compute_rate_series(words)
    return AnalysisResult(sentences=sentences, moments=moments, stats=stats, rate_series=rate_series)
