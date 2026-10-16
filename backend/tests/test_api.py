import io
import wave

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


class FakeASR:
    model_name = "fake"

    def transcribe(self, path):
        from app.schemas import Word

        return [
            Word(text="Hi", start=0.0, end=0.3),
            Word(text="um", start=0.5, end=0.8),
            Word(text="there.", start=1.0, end=1.4),
            Word(text="Bye.", start=3.0, end=3.4),
        ]


class FakeCoach:
    def coach(self, question, sentences, stats, moments, scenario="interview", gaze=None):
        from app.schemas import CoachReport

        return CoachReport(
            source="heuristic",
            summary_zh=[],
            strengths=[],
            growth_areas=[],
            follow_ups=["a", "b", "c"],
        )


@pytest.fixture
def client(tmp_path):
    app = create_app(asr=FakeASR(), coach=FakeCoach(), data_dir=tmp_path)
    return TestClient(app)


def wav_bytes():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(16000)
        f.writeframes(b"\x00\x00" * 1600)
    return buf.getvalue()


def test_full_session_flow(client):
    r = client.post(
        "/api/sessions",
        files={"audio": ("rec.wav", wav_bytes(), "audio/wav")},
        data={"question": "Introduce yourself", "scenario": "interview"},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["stats"]["word_count"] == 4
    assert data["stats"]["filler_count"] == 1
    assert data["stats"]["pause_count"] == 1
    assert data["stats"]["sentence_count"] == 2
    assert len(data["rate_series"]) >= 1
    assert data["coach"]["summary_zh"] == []
    assert data["coach"]["follow_ups"] == ["a", "b", "c"]
    assert data["audio_url"].startswith("/api/sessions/")
    sid = data["id"]

    r2 = client.get(f"/api/sessions/{sid}")
    assert r2.status_code == 200
    assert r2.json()["id"] == sid

    r3 = client.get(f"/api/sessions/{sid}/audio")
    assert r3.status_code == 200
    assert r3.headers["content-type"].startswith("audio/")

    r4 = client.get("/api/sessions")
    assert sid in [s["id"] for s in r4.json()]


def test_missing_audio_422(client):
    r = client.post("/api/sessions", data={"question": "x"})
    assert r.status_code == 422


def test_404_unknown_session(client):
    assert client.get("/api/sessions/nope").status_code == 404


def test_scenario_saved_and_returned(client):
    r = client.post(
        "/api/sessions",
        files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
        data={"question": "q", "scenario": "speech"},
    )
    assert r.status_code == 200
    assert r.json()["scenario"] == "speech"


def test_scenario_defaults_to_speech(client):
    r = client.post(
        "/api/sessions",
        files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
        data={"question": "q"},
    )
    assert r.json()["scenario"] == "speech"


def test_invalid_scenario_422(client):
    r = client.post(
        "/api/sessions",
        files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
        data={"question": "q", "scenario": "wedding"},
    )
    assert r.status_code == 422


def test_health(client):
    assert client.get("/api/health").status_code == 200


@pytest.mark.skipif(
    not __import__("os").path.isdir(
        __import__("os").path.abspath(
            __import__("os").path.join(
                __import__("os").path.dirname(__import__("app").__file__),
                "..", "..", "frontend", "dist",
            )
        )
    ),
    reason="前端未构建（dist 不存在）",
)
def test_index_html_no_cache(client):
    """SPA 入口必须 no-cache，否则发新版后用户会卡在旧 bundle（真实踩过的坑）。"""
    r = client.get("/")
    assert r.status_code == 200
    assert "no-cache" in r.headers.get("cache-control", "").lower()
    assert 'id="root"' in r.text


def test_gaze_moments_merged_into_timeline(client):
    import json

    series = [
        {"t": i * 0.25, "pitch": 18.0 if 12 <= i < 24 else 2.0, "yaw": 0.0, "smile": 0.5, "face": True}
        for i in range(40)
    ]
    r = client.post(
        "/api/sessions",
        files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
        data={"question": "q", "scenario": "speech", "gaze": json.dumps(series)},
    )
    assert r.status_code == 200
    gaze_moments = [m for m in r.json()["moments"] if m["type"] == "gaze"]
    assert len(gaze_moments) == 1
    assert "Looking at notes" in gaze_moments[0]["detail"]
