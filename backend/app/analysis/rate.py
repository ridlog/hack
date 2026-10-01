"""语速统计：净语速（扣除停顿）与毛语速，以及语速随时间的采样曲线。"""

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


def compute_rate_series(
    words: list[Word], window_s: float = 8.0, step_s: float = 2.0
) -> list[dict]:
    """滑动窗口净语速曲线：返回 [{"t": 秒, "wpm": 词/分钟}, ...]。

    窗口内按词起点计数（不含标点语义），音频短于窗口时返回覆盖全时长的单点。
    """
    if not words or window_s <= 0 or step_s <= 0:
        return []
    duration = words[-1].end - words[0].start
    starts = [wd.start for wd in words]
    if duration <= window_s:
        return [{"t": 0.0, "wpm": round(len(words) / (max(duration, 1e-6) / 60), 1)}]

    points: list[dict] = []
    t = 0.0
    while t + window_s <= duration + 1e-6:
        lo, hi = t, t + window_s
        count = sum(1 for s in starts if lo <= s < hi)
        points.append({"t": round(t, 2), "wpm": round(count / (window_s / 60), 1)})
        t += step_s
    if not points:  # 极端边界：窗口大于步长却放不进任何一个整窗
        points.append({"t": 0.0, "wpm": round(len(words) / (max(duration, 1e-6) / 60), 1)})
    return points
