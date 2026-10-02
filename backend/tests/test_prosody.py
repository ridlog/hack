"""声音表现力（韵律）分析测试：用合成信号验证音高提取与单调判定。"""

import io
import wave

import numpy as np

from app.analysis.prosody import analyze_prosody


def write_wav(samples: np.ndarray, rate: int = 16000) -> str:
    import tempfile, os

    fd, path = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes(pcm.tobytes())
    return path


def sine_chunks(freqs, sec_each=0.5, rate=16000):
    out = []
    for f in freqs:
        t = np.arange(int(sec_each * rate)) / rate
        out.append(0.5 * np.sin(2 * np.pi * f * t))
    return np.concatenate(out)


def test_constant_pitch_is_monotone():
    path = write_wav(sine_chunks([110] * 8))  # 4 秒恒定 110Hz
    r = analyze_prosody(path)
    assert r["monotone"] is True
    assert abs(r["mean_hz"] - 110) < 6
    assert r["range_st"] < 1.5
    assert r["voiced_ratio"] > 0.5
    assert len(r["series"]) > 5


def test_varying_pitch_is_expressive():
    path = write_wav(sine_chunks([110, 165, 110, 185, 110, 155] * 2))
    r = analyze_prosody(path)
    assert r["monotone"] is False
    assert r["range_st"] > 3.0


def test_silence_has_no_pitch():
    path = write_wav(np.zeros(32000))
    r = analyze_prosody(path)
    assert r["monotone"] is None
    assert r["voiced_ratio"] < 0.05


def test_short_audio_is_none():
    path = write_wav(np.zeros(800))
    r = analyze_prosody(path)
    assert r["monotone"] is None


def test_series_shape():
    path = write_wav(sine_chunks([120, 150], sec_each=1.0))
    r = analyze_prosody(path)
    assert all(set(p) == {"t", "hz"} for p in r["series"])
    assert r["series"][0]["t"] == 0.0
