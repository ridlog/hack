import io
import wave

import numpy as np

from app.asr import load_wav_16k


def wav_file(samples: np.ndarray, rate: int, channels: int = 1) -> io.BytesIO:
    buf = io.BytesIO()
    pcm = np.clip(samples, -1, 1)
    pcm = (pcm * 32767).astype("<i2")
    if channels > 1:
        pcm = np.repeat(pcm, channels)  # 逐样本复制成 L,R 交错帧
    with wave.open(buf, "wb") as f:
        f.setnchannels(channels)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes(pcm.tobytes())
    buf.seek(0)
    return buf


def test_mono_passthrough(tmp_path):
    p = tmp_path / "a.wav"
    p.write_bytes(wav_file(np.array([0, 0.5, -0.5, 1], dtype=np.float32), 16000).getvalue())
    out = load_wav_16k(str(p))
    assert out.dtype == np.float32
    assert abs(out[1] - 0.5) < 0.01


def test_stereo_mixdown(tmp_path):
    p = tmp_path / "b.wav"
    p.write_bytes(wav_file(np.array([1, -1], dtype=np.float32), 16000, channels=2).getvalue())
    out = load_wav_16k(str(p))
    assert abs(out[0] - 1.0) < 0.01
    assert abs(out[1] - (-1.0)) < 0.01


def test_resample_to_16k(tmp_path):
    rate = 48000
    samples = np.sin(np.linspace(0, 100, num=rate))  # 1 秒
    p = tmp_path / "c.wav"
    p.write_bytes(wav_file(samples.astype(np.float32), rate).getvalue())
    out = load_wav_16k(str(p))
    assert len(out) == 16000
