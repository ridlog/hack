"""ASR 封装：faster-whisper（本地，词级时间戳）。VAD 关闭——停顿要靠真实时间轴检测。"""

from __future__ import annotations

import os
import wave

import numpy as np

from app.schemas import Word

_DEMO_WORDS = [
    ("Hi,", 0.0, 0.35),
    ("um", 0.6, 1.1),
    ("I", 1.2, 1.4),
    ("am", 1.5, 1.7),
    ("a", 1.8, 1.95),
    ("graduate", 2.0, 2.6),
    ("student", 2.7, 3.2),
    ("at", 3.3, 3.45),
    ("CUHK.", 3.5, 4.0),
    ("I", 5.8, 6.0),
    ("study", 6.1, 6.5),
    ("AI.", 6.6, 7.0),
]


def load_wav_16k(path: str) -> np.ndarray:
    """读取 PCM WAV，混音为单声道并线性插值重采样到 16kHz float32。

    不走 PyAV：新版 av 移除了 faster-whisper 依赖的 metadata_errors 参数，
    而产品链路里浏览器端总是上传 WAV，标准库 wave 即可覆盖。
    """
    with wave.open(path, "rb") as f:
        rate = f.getframerate()
        channels = f.getnchannels()
        width = f.getsampwidth()
        raw = f.readframes(f.getnframes())

    if width == 2:
        data = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    elif width == 4:
        data = np.frombuffer(raw, dtype="<i4").astype(np.float32) / 2147483648.0
    elif width == 1:
        data = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    else:
        raise ValueError(f"unsupported sample width: {width}")

    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)

    if rate != 16000 and len(data) > 0:
        target_len = int(round(len(data) * 16000 / rate))
        if target_len > 0:
            data = np.interp(
                np.linspace(0, len(data) - 1, num=target_len),
                np.arange(len(data)),
                data,
            ).astype(np.float32)
    return np.asarray(data, dtype=np.float32)


class FakeASR:
    """离线演示/测试用的固定转写。"""

    model_name = "fake"

    def __init__(self, words: list[Word] | None = None):
        self._words = words or [Word(text=t, start=s, end=e) for t, s, e in _DEMO_WORDS]

    def transcribe(self, path: str) -> list[Word]:
        return [w.model_copy() for w in self._words]


class FasterWhisperASR:
    def __init__(self, model_size: str | None = None):
        from faster_whisper import WhisperModel

        size = model_size or os.environ.get("ELO_ASR_MODEL", "base.en")
        self.model_name = size
        self._model = WhisperModel(size, device="cpu", compute_type="int8")

    def transcribe(self, path: str) -> list[Word]:
        try:
            audio = load_wav_16k(path)
        except (wave.Error, ValueError):
            audio = path  # 非 PCM WAV 时回退给 faster-whisper 自行解码
        segments, _info = self._model.transcribe(
            audio, language="en", word_timestamps=True, vad_filter=False
        )
        words: list[Word] = []
        for seg in segments:
            for w in seg.words or []:
                text = w.word.strip()
                if not text:
                    continue
                start = float(w.start)
                end = max(float(w.end), start + 0.01)
                words.append(Word(text=text, start=round(start, 3), end=round(end, 3)))
        return words


def get_asr():
    """Provider 路由：ELO_FAKE_ASR > ELO_ASR_PROVIDER(local|assemblyai) > 本地 whisper。"""
    if os.environ.get("ELO_FAKE_ASR") == "1":
        return FakeASR()
    provider = os.environ.get("ELO_ASR_PROVIDER", "local")
    if provider == "assemblyai":
        from app.asr_assemblyai import AssemblyAIASR

        return AssemblyAIASR()
    return FasterWhisperASR()
