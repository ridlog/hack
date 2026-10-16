"""gaze 时序分析：低头看稿检测（状态机）、扫视区覆盖、表情均值。

输入是前端 MediaPipe 采集的相对度数时序（pitch/yaw 已对个体基线归零）。
视频帧永不上传——后端只接收这份几 KB 的时序。
"""

from __future__ import annotations

from statistics import median

from app.schemas import GazeOut, Moment

_DOWN_PITCH = 12.0        # 相对基线低头阈值（度）
_ENTER_SAMPLES = 3        # 连续 3 个样本（4Hz 下 0.75s）才算进入低头
_EXIT_SAMPLES = 2
_MIN_MOMENT_S = 1.0       # 低头段短于 1s 不报
_ZONE_DEG = 10.0          # |yaw| 超出视为偏左/偏右
_MIN_VALID = 20           # 有效样本不足则不分析
_MAX_SERIES = 200


def _downsample(series: list[dict], limit: int = _MAX_SERIES) -> list[dict]:
    if len(series) <= limit:
        return series
    step = len(series) / limit
    return [series[int(i * step)] for i in range(limit)]


def _zone(yaw: float) -> str:
    if yaw <= -_ZONE_DEG:
        return "left"
    if yaw >= _ZONE_DEG:
        return "right"
    return "center"


def analyze_gaze(series: list[dict]) -> dict:
    """返回 {"summary": GazeOut | None, "moments": list[Moment], "series": 精简时序}。"""
    trimmed = [
        {
            "t": float(s.get("t", 0)),
            "pitch": float(s.get("pitch", 0)),
            "yaw": float(s.get("yaw", 0)),
            "smile": float(s.get("smile", 0)),
            "face": bool(s.get("face", 1)),
        }
        for s in series
    ]
    valid = [s for s in trimmed if s["face"]]
    if len(valid) < _MIN_VALID:
        return {"summary": None, "moments": [], "series": _downsample(trimmed)}

    total_span = max(valid[-1]["t"] - valid[0]["t"], 1e-6)

    # ── 低头段状态机 ──────────────────────────────
    moments: list[Moment] = []
    down_start: float | None = None
    below_run = 0
    above_run = 0
    down_time = 0.0
    for i, s in enumerate(valid):
        is_down = s["pitch"] >= _DOWN_PITCH
        if is_down:
            above_run += 1
            below_run = 0
            if above_run >= _ENTER_SAMPLES and down_start is None:
                down_start = valid[i - _ENTER_SAMPLES + 1]["t"]
        else:
            below_run += 1
            above_run = 0
            if below_run >= _EXIT_SAMPLES and down_start is not None:
                end = valid[i - _EXIT_SAMPLES + 1]["t"]
                dur = end - down_start
                if dur >= _MIN_MOMENT_S:
                    moments.append(
                        Moment(
                            type="gaze",
                            start=round(down_start, 2),
                            end=round(end, 2),
                            duration=round(dur, 2),
                            detail=f"Looking at notes for {dur:.1f}s",
                        )
                    )
                    down_time += dur
                down_start = None
                below_run = 0
    if down_start is not None:
        end = valid[-1]["t"]
        dur = end - down_start
        if dur >= _MIN_MOMENT_S:
            moments.append(
                Moment(
                    type="gaze",
                    start=round(down_start, 2),
                    end=round(end, 2),
                    duration=round(dur, 2),
                    detail=f"Looking at notes for {dur:.1f}s",
                )
            )
            down_time += dur

    # ── 扫视区与表情 ──────────────────────────────
    zone_counts = {"left": 0, "center": 0, "right": 0}
    for s in valid:
        zone_counts[_zone(s["yaw"])] += 1
    zones = {z: round(c / len(valid), 3) for z, c in zone_counts.items()}
    coverage = sum(1 for r in zones.values() if r >= 0.05)
    fixed_ratio = round(max(zones.values()), 3)
    smile_mean = round(sum(s["smile"] for s in valid) / len(valid), 3)
    note_ratio = round(down_time / total_span, 3)

    summary = GazeOut(
        note_ratio=note_ratio,
        zones=zones,
        coverage=coverage,
        fixed_ratio=fixed_ratio,
        smile_mean=smile_mean,
        samples=len(valid),
    )
    return {"summary": summary, "moments": moments, "series": _downsample(trimmed)}
