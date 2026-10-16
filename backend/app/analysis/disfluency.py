"""不连贯检测：纯填充词、拉长音、弱化词（bigram）与停顿。"""

from __future__ import annotations

import re

from app.schemas import Moment, Word

from app.analysis.sentences import ends_sentence

# 拉长音压缩后的基础形态（emmmm -> em）
_PURE_SQUEEZED = {"um", "uh", "er", "em", "hm", "mm", "m", "ah", "eh"}
_WEAK_WORDS = {"like", "basically", "actually", "literally", "just", "really"}
_WEAK_BIGRAMS = {("you", "know"), ("i", "mean"), ("sort", "of"), ("kind", "of")}
_CHINESE_FILLERS = {"嗯", "呃", "啊", "额", "诶", "欸", "嗯嗯", "那个", "就是说"}
_STRIP = ".,!?;:\"'`“”’‘()（）…。，、！？；："
_SQUEEZE = re.compile(r"(.)\1+")


def normalize_token(token: str) -> str:
    return token.strip().strip(_STRIP).lower()


def is_pure_filler(norm: str) -> bool:
    if not norm:
        return False
    if norm in _CHINESE_FILLERS:
        return True
    if not norm.isascii():
        return False
    return _SQUEEZE.sub(r"\1", norm) in _PURE_SQUEEZED


def detect_fillers(words: list[Word]) -> list[Moment]:
    moments: list[Moment] = []
    for i, word in enumerate(words):
        norm = normalize_token(word.text)
        if not norm:
            continue
        if is_pure_filler(norm):
            moments.append(
                Moment(
                    type="elongation" if len(norm) >= 4 else "filler",
                    start=word.start,
                    end=word.end,
                    detail=word.text.strip(),
                    word_indexes=[i, i],
                )
            )
        elif norm in _WEAK_WORDS:
            moments.append(
                Moment(type="weak", start=word.start, end=word.end, detail=norm, word_indexes=[i, i])
            )
        elif i + 1 < len(words):
            nxt = normalize_token(words[i + 1].text)
            if (norm, nxt) in _WEAK_BIGRAMS:
                moments.append(
                    Moment(
                        type="weak",
                        start=word.start,
                        end=words[i + 1].end,
                        detail=f"{norm} {nxt}",
                        word_indexes=[i, i + 1],
                    )
                )
    return moments


def detect_pauses(words: list[Word], min_pause: float = 1.2) -> list[Moment]:
    moments: list[Moment] = []
    for a, b in zip(words, words[1:]):
        gap = b.start - a.end
        if gap >= min_pause:
            moments.append(
                Moment(
                    type="pause",
                    start=a.end,
                    end=b.start,
                    duration=round(gap, 2),
                    detail=f"Pause {gap:.1f}s",
                    at_boundary=ends_sentence(a.text),
                )
            )
    return moments
