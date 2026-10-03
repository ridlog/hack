"""声音表现力（韵律）分析：音高提取、单调判定与语调曲线。

纯 numpy 自相关法：足够准（语音基频 60–400Hz 区间）、零额外依赖、可单测。
演讲场景的核心痛点是 monotone——本模块为其提供量化证据。
"""

from __future__ import annotations

import numpy as np

from app.asr import load_wav_16k

_FRAME_S = 0.05
_HOP_S = 0.025
_FMIN, _FMAX = 60, 400
_ENERGY_GATE = 0.015  # 低于此 RMS 视为静音
_CONF_GATE = 0.45     # 自相关峰值置信度，低于此视为非周期（清音）
_MIN_VOICED = 12      # 少于此数量的有声帧不足以判定单调
_MAX_SERIES = 200     # 存储与传输的曲线上限


def extract_pitch_series(audio: np.ndarray, sr: int = 16000) -> list[dict]:
    """逐帧自相关提取基频，返回 [{t, hz}]，静音与清音帧跳过。"""
    fl = int(_FRAME_S * sr)
    hop = int(_HOP_S * sr)
    n = len(audio)
    if n < fl:
        return []
    lag_min, lag_max = int(sr / _FMAX), int(sr / _FMIN)
    out: list[dict] = []
    for start in range(0, n - fl, hop):
        frame = audio[start : start + fl]
        if frame.std() < _ENERGY_GATE:
            continue
        frame = frame - frame.mean()
        ac = np.correlate(frame, frame, mode="full")[fl - 1 :]
        if ac[0] <= 0 or lag_max >= len(ac):
            continue
        peak = int(np.argmax(ac[lag_min:lag_max])) + lag_min
        if ac[peak] / ac[0] < _CONF_GATE:
            continue
        out.append({"t": round(start / sr, 2), "hz": round(sr / peak, 1)})
    return out


def _downsample(series: list[dict], limit: int = _MAX_SERIES) -> list[dict]:
    if len(series) <= limit:
        return series
    step = len(series) / limit
    return [series[int(i * step)] for i in range(limit)]


def analyze_prosody(path: str) -> dict:
    """返回 {mean_hz, std_st, range_st, voiced_ratio, monotone, series}。

    monotone 判定：90/10 分位半音跨度 < 3（表达良好的演讲通常 4–12）。
    音频过短或有声帧不足时 monotone=None（证据不足，不妄下结论）。
    文件不可读/非 PCM WAV（如现场录音误传 webm）时返回中性结果，绝不抛错。
    """
    neutral = {"mean_hz": 0.0, "std_st": 0.0, "range_st": 0.0,
               "voiced_ratio": 0.0, "monotone": None, "series": []}
    try:
        audio = load_wav_16k(path)
    except Exception:
        return neutral
    fl = int(_FRAME_S * 16000)
    hop = int(_HOP_S * 16000)
    total_frames = max(1, (len(audio) - fl) // hop + 1) if len(audio) >= fl else 0

    if len(audio) < 16000 * 0.6:
        return {**neutral, "series": []}

    series = extract_pitch_series(audio)
    voiced_ratio = round(len(series) / total_frames, 3)
    hz = np.array([p["hz"] for p in series])

    if len(series) < _MIN_VOICED:
        return {"mean_hz": 0.0, "std_st": 0.0, "range_st": 0.0,
                "voiced_ratio": voiced_ratio, "monotone": None,
                "series": _downsample(series)}

    st = 12 * np.log2(hz / float(np.median(hz)))
    mean_hz = round(float(np.median(hz)), 1)
    std_st = round(float(st.std()), 2)
    range_st = round(float(np.percentile(st, 90) - np.percentile(st, 10)), 2)
    return {
        "mean_hz": mean_hz,
        "std_st": std_st,
        "range_st": range_st,
        "voiced_ratio": voiced_ratio,
        "monotone": bool(range_st < 3.0),
        "series": _downsample(series),
    }
