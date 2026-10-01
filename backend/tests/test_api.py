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
    def coach(self, question, sentences, stats, moments):
        from app.schemas import CoachReport

        return CoachReport(
            source="heuristic",
            summary_zh=["ok"],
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
        data={"question": "Introduce yourself"},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["stats"]["word_count"] == 4
    assert data["stats"]["filler_count"] == 1
    assert data["stats"]["pause_count"] == 1
    assert data["stats"]["sentence_count"] == 2
    assert len(data["rate_series"]) >= 1
    assert data["coach"]["summary_zh"] == ["ok"]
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


def test_health(client):
    assert client.get("/api/health").status_code == 200
