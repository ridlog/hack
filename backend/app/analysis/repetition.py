"""重复用语检测：同词连用、句式依赖（句首模式）与高频依赖词。"""

from __future__ import annotations

from collections import Counter

from app.schemas import Moment, Sentence, Word

from app.analysis.disfluency import _WEAK_WORDS, is_pure_filler, normalize_token

# 这些词开头的句子是正常叙述，不作为句式依赖
_PRONOUN_OPENERS = {"i", "it", "this", "that", "we", "they", "you", "he", "she", "my", "the", "a", "an"}


def detect_immediate_repeats(words: list[Word], max_run: int = 8) -> list[Moment]:
    moments: list[Moment] = []
    i, n = 0, len(words)
    while i < n:
        norm = normalize_token(words[i].text)
        if not norm or is_pure_filler(norm):
            i += 1
            continue
        j = i
        while j + 1 < n and j + 1 - i < max_run and normalize_token(words[j + 1].text) == norm:
            j += 1
        run = j - i + 1
        if run >= 2:
            moments.append(
                Moment(
                    type="repeat",
                    start=words[i].start,
                    end=words[j].end,
                    detail=f'"{words[i].text.strip()}" ×{run}',
                    word_indexes=[i, j],
                )
            )
            i = j + 1
        else:
            i += 1
    return moments


def _first_token(sentence: Sentence) -> tuple[str, str]:
    """返回 (归一化句首词, 原文显示用句首词)。优先取词级信息，纯文本句子回退到 text。"""
    if sentence.words:
        raw = sentence.words[0].text
    else:
        raw = sentence.text.strip().split(" ", 1)[0] if sentence.text.strip() else ""
    return normalize_token(raw), raw.strip()


def detect_opener_patterns(sentences: list[Sentence], min_count: int = 3) -> list[Moment]:
    firsts: list[tuple[str, str, Sentence]] = []
    for sentence in sentences:
        tok, raw = _first_token(sentence)
        if tok and not is_pure_filler(tok) and tok not in _PRONOUN_OPENERS:
            firsts.append((tok, raw, sentence))
    counts = Counter(tok for tok, _, _ in firsts)
    moments: list[Moment] = []
    for tok, count in counts.items():
        if count >= min_count:
            _, raw, first = next(f for f in firsts if f[0] == tok)
            start = first.words[0].start if first.words else first.start
            end = first.words[0].end if first.words else min(first.start + 0.4, first.end)
            moments.append(
                Moment(
                    type="opener",
                    start=start,
                    end=end,
                    detail=f'{count} sentences start with "{raw}"',
                )
            )
    return moments


def detect_crutch_words(words: list[Word], min_count: int = 4) -> list[Moment]:
    counts: Counter = Counter()
    first_pos: dict[str, int] = {}
    for i, word in enumerate(words):
        norm = normalize_token(word.text)
        if norm in _WEAK_WORDS:
            counts[norm] += 1
            first_pos.setdefault(norm, i)
    moments: list[Moment] = []
    for tok, count in counts.items():
        if count >= min_count:
            i = first_pos[tok]
            moments.append(
                Moment(
                    type="crutch",
                    start=words[i].start,
                    end=words[i].end,
                    detail=f'"{tok}" occurs {count} times',
                    word_indexes=[i, i],
                )
            )
    return moments
