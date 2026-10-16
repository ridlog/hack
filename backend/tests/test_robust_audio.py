"""音频健壮性测试：非 WAV 输入不得 500——prosody 降级、ASR 失败返回明确错误。"""

import pytest
from fastapi.testclient import TestClient

from app.analysis.prosody import analyze_prosody
from app.main import create_app


class FakeASR:
    model_name = "fake"

    def transcribe(self, path):
        from app.schemas import Word

        return [Word(text="Hi.", start=0.0, end=0.3)]


class BoomASR:
    model_name = "fake"

    def transcribe(self, path):
        raise RuntimeError("转写失败")


class FakeCoach:
    def coach(self, question, sentences, stats, moments, scenario="interview", gaze=None):
        from app.schemas import CoachReport

        return CoachReport(
            source="heuristic", summary_zh=[], strengths=[], growth_areas=[], follow_ups=["a", "b", "c"]
        )


def test_prosody_on_garbage_file_degrades(tmp_path):
    bad = tmp_path / "not-a.wav"
    bad.write_bytes(b"this is webm garbage, definitely not RIFF")
    r = analyze_prosody(str(bad))
    assert r["monotone"] is None
    assert r["series"] == []
    assert r["voiced_ratio"] == 0.0


def test_prosody_on_missing_file_degrades(tmp_path):
    r = analyze_prosody(str(tmp_path / "nope.wav"))
    assert r["monotone"] is None


def test_asr_failure_returns_502_not_500(tmp_path, monkeypatch):
    monkeypatch.delenv("ELO_SECRET", raising=False)
    client = TestClient(create_app(asr=BoomASR(), coach=FakeCoach(), data_dir=str(tmp_path)))
    r = client.post(
        "/api/sessions",
        files={"audio": ("a.wav", b"\x00" * 4000, "audio/wav")},
        data={"question": "q"},
    )
    assert r.status_code == 502
    assert "Transcription failed" in r.json()["detail"]


def test_garbage_audio_still_reaches_analysis(tmp_path, monkeypatch):
    """现场录音路径曾有 webm 伪 WAV 导致 prosody 崩溃 500——必须降级继续。"""
    monkeypatch.delenv("ELO_SECRET", raising=False)
    client = TestClient(create_app(asr=FakeASR(), coach=FakeCoach(), data_dir=str(tmp_path)))
    r = client.post(
        "/api/sessions",
        files={"audio": ("recording.wav", b"webm-garbage-not-riff" * 300, "audio/wav")},
        data={"question": "q"},
    )
    assert r.status_code == 200
    assert r.json()["prosody"]["monotone"] is None
