"""内测门禁测试：设置 ELO_BETA_USER/PASSWORD 后，除白名单外全部 /api/* 需要 登录 Cookie。"""

import io
import wave

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


class FakeASR:
    model_name = "fake"

    def transcribe(self, path):
        from app.schemas import Word

        return [Word(text="Hi.", start=0.0, end=0.3)]


class FakeCoach:
    def coach(self, question, sentences, stats, moments):
        from app.schemas import CoachReport

        return CoachReport(
            source="heuristic", summary_zh=[], strengths=[], growth_areas=[], follow_ups=["a", "b", "c"]
        )


@pytest.fixture
def gated_app(monkeypatch, tmp_path):
    monkeypatch.setenv("ELO_BETA_USER", "beta")
    monkeypatch.setenv("ELO_BETA_PASSWORD", "Elo-Beta-2026!")
    monkeypatch.setenv("ELO_SECRET", "test-secret")
    return create_app(asr=FakeASR(), coach=FakeCoach(), data_dir=str(tmp_path))


@pytest.fixture
def gated(gated_app):
    return TestClient(gated_app)


def wav_bytes():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(16000)
        f.writeframes(b"\x00\x00" * 1600)
    return buf.getvalue()


def test_gate_off_by_default(monkeypatch, tmp_path):
    monkeypatch.delenv("ELO_BETA_USER", raising=False)
    monkeypatch.delenv("ELO_BETA_PASSWORD", raising=False)
    client = TestClient(create_app(asr=FakeASR(), coach=FakeCoach(), data_dir=str(tmp_path)))
    assert client.get("/api/sessions").status_code == 200
    assert client.get("/api/auth/me").json() == {"beta_required": False, "authed": True}


def test_me_reports_gate(gated):
    assert gated.get("/api/auth/me").json() == {"beta_required": True, "authed": False}


def test_protected_api_401_without_login(gated):
    assert gated.get("/api/sessions").status_code == 401
    assert gated.post(
        "/api/sessions",
        files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
        data={"question": "q"},
    ).status_code == 401


def test_whitelisted_endpoints_open(gated):
    assert gated.get("/api/health").status_code == 200
    assert gated.get("/api/auth/me").status_code == 200
    assert gated.post("/api/login", json={"username": "beta", "password": "wrong"}).status_code == 401


def test_login_success_grants_access(gated):
    r = gated.post("/api/login", json={"username": "beta", "password": "Elo-Beta-2026!"})
    assert r.status_code == 200
    assert r.json() == {"ok": True}
    assert gated.get("/api/sessions").status_code == 200
    assert gated.get("/api/auth/me").json()["authed"] is True


def test_full_flow_with_audio_after_login(gated):
    gated.post("/api/login", json={"username": "beta", "password": "Elo-Beta-2026!"})
    r = gated.post(
        "/api/sessions",
        files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
        data={"question": "q"},
    )
    assert r.status_code == 200
    sid = r.json()["id"]
    assert gated.get(f"/api/sessions/{sid}/audio").status_code == 200


def test_logout_revokes(gated):
    gated.post("/api/login", json={"username": "beta", "password": "Elo-Beta-2026!"})
    assert gated.post("/api/logout").status_code == 200
    assert gated.get("/api/sessions").status_code == 401
