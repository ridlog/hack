"""语速统计：净语速（扣除停顿）与毛语速。"""

from __future__ import annotations

from app.schemas import Moment, Word


def compute_rate(words: list[Word], pauses: list[Moment]) -> dict:
    if not words:
        return {"duration_s": 0.0, "word_count": 0, "net_wpm": 0.0, "gross_wpm": 0.0}
    duration = words[-1].end - words[0].start
    pause_total = sum(p.duration or 0.0 for p in pauses if p.duration)
    speaking = max(duration - pause_total, 1e-6)
    n = len(words)
    return {
        "duration_s": round(duration, 2),
        "word_count": n,
        "net_wpm": round(n / (speaking / 60), 2),
        "gross_wpm": round(n / (max(duration, 1e-6) / 60), 2),
    }
