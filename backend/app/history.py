"""Personal practice history aggregation."""

from __future__ import annotations

import math
from collections import Counter
from typing import Any

from app.schemas import HistoryMetrics, HistorySession

def build_history_sessions(items: list[dict[str, Any]]) -> list[HistorySession]:
    sessions = [build_history_session(item) for item in items]
    sessions.sort(key=lambda s: s.created_at, reverse=True)
    return sessions


def build_history_session(data: dict[str, Any]) -> HistorySession:
    return HistorySession(
        id=str(data.get("id", "")),
        created_at=str(data.get("created_at", "")),
        question=str(data.get("question", "")),
        scenario=data.get("scenario") if data.get("scenario") in ("interview", "speech") else "speech",
        duration_s=_number(data.get("duration_s")) or 0.0,
        metrics=HistoryMetrics(
            filler_rate=_filler_rate(data.get("stats")),
            note_ratio=_note_ratio(data.get("gaze")),
            pitch_range=_pitch_range(data.get("prosody")),
            net_wpm=_net_wpm(data.get("stats")),
        ),
        crutch_counts=_crutch_counts(data),
    )


def public_session(data: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in data.items() if not k.startswith("_")}


def _filler_rate(stats: Any) -> float | None:
    if not isinstance(stats, dict):
        return None
    words = _number(stats.get("word_count"))
    fillers = _number(stats.get("filler_count"))
    if words is None or words <= 0 or fillers is None:
        return None
    return _round(100 * fillers / words)


def _note_ratio(gaze: Any) -> float | None:
    if not isinstance(gaze, dict):
        return None
    samples = _number(gaze.get("samples"))
    ratio = _number(gaze.get("note_ratio"))
    if samples is None or samples <= 0 or ratio is None:
        return None
    return _round(100 * ratio)


def _pitch_range(prosody: Any) -> float | None:
    if not isinstance(prosody, dict):
        return None
    if prosody.get("monotone") is None:
        return None
    return _round(_number(prosody.get("range_st")))


def _net_wpm(stats: Any) -> float | None:
    if not isinstance(stats, dict):
        return None
    words = _number(stats.get("word_count"))
    value = _number(stats.get("net_wpm"))
    if words is None or words <= 0 or value is None:
        return None
    return _round(value)


def _crutch_counts(data: dict[str, Any]) -> dict[str, int]:
    counts: Counter[str] = Counter()
    for moment in data.get("moments") or []:
        # crutch 是同词的汇总事件；只数逐次 weak，防止重复计入。
        if not isinstance(moment, dict) or moment.get("type") != "weak":
            continue
        detail = str(moment.get("detail") or "").strip().lower()
        if not detail:
            continue
        term = detail
        if term:
            counts[term] += 1

    top = data.get("stats", {}).get("top_crutch") if isinstance(data.get("stats"), dict) else None
    if isinstance(top, dict):
        for term, value in top.items():
            clean = str(term).strip().lower()
            count = int(value) if isinstance(value, int) and value > 0 else 0
            if clean and clean not in counts and count:
                counts[clean] = count

    return dict(sorted(counts.items(), key=lambda item: (-item[1], item[0])))


def _number(value: Any) -> float | None:
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return None
    if not math.isfinite(value):
        return None
    return float(value)


def _round(value: float | None) -> float | None:
    if value is None:
        return None
    return round(value, 2)
