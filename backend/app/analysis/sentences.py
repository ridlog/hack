"""把带时间戳的词流切成句子：按终止标点、最大间隔或连词意群断句。"""

from __future__ import annotations

from app.schemas import Sentence, Word

_TERMINALS = (".", "!", "?", "。", "！", "？")
_CLOSERS = "\"'”’)）"
# 口语中承接词开启新意羢单元；前面已有一定长度分句时在此断句
_CONJUNCTIONS = {"and", "so", "but", "because", "yeah", "well", "okay"}
_CONJ_MIN_WORDS = 4


def _ends_sentence(token: str) -> bool:
    return token.rstrip(_CLOSERS).endswith(_TERMINALS)


def ends_sentence(token: str) -> bool:
    """公开给其他模块复用：词是否以终止标点收尾（即句边界）。"""
    return _ends_sentence(token)


def _starts_new_clause(word: Word, current: list[Word]) -> bool:
    if len(current) < _CONJ_MIN_WORDS:
        return False
    tok = word.text.strip().rstrip("".join(_TERMINALS) + _CLOSERS + ",").lower()
    return tok in _CONJUNCTIONS


def _make(words: list[Word], index: int) -> Sentence:
    return Sentence(
        index=index,
        start=words[0].start,
        end=words[-1].end,
        text=" ".join(w.text.strip() for w in words),
        words=words,
    )


def build_sentences(words: list[Word], max_gap: float = 2.5) -> list[Sentence]:
    sentences: list[Sentence] = []
    current: list[Word] = []
    for word in words:
        if current:
            gap = word.start - current[-1].end
            if gap > max_gap or _starts_new_clause(word, current):
                sentences.append(_make(current, len(sentences)))
                current = []
        current.append(word)
        if _ends_sentence(word.text):
            sentences.append(_make(current, len(sentences)))
            current = []
    if current:
        sentences.append(_make(current, len(sentences)))
    return sentences
