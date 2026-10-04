import io
import json
import wave

from fastapi.testclient import TestClient

from app.history import build_history_session
from app.main import create_app
from app.store import SessionStore


class FakeASR:
    model_name = "fake"

    def transcribe(self, path):
        from app.schemas import Word

        return [
            Word(text="Actually", start=0.0, end=0.2),
            Word(text="I", start=0.25, end=0.3),
            Word(text="mean", start=0.35, end=0.45),
            Word(text="um", start=0.5, end=0.7),
            Word(text="hello.", start=0.8, end=1.1),
        ]


class FakeCoach:
    def coach(self, question, sentences, stats, moments, scenario="interview", gaze=None):
        from app.schemas import CoachReport

        return CoachReport(source="heuristic", summary_zh=[], strengths=[], growth_areas=[], follow_ups=[])


def wav_bytes():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(16000)
        f.writeframes(b"\x00\x00" * 1600)
    return buf.getvalue()


def post_session(client: TestClient, question="q", gaze=None):
    data = {"question": question, "scenario": "speech"}
    if gaze is not None:
        data["gaze"] = json.dumps(gaze)
    return client.post(
        "/api/sessions",
        files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
        data=data,
    )


def make_client(tmp_path):
    return TestClient(create_app(asr=FakeASR(), coach=FakeCoach(), data_dir=str(tmp_path)))


def test_history_is_browser_personal_for_list_detail_and_audio(tmp_path):
    a = make_client(tmp_path)
    b = make_client(tmp_path)

    sid_a = post_session(a, "owned by a").json()["id"]
    sid_b = post_session(b, "owned by b").json()["id"]

    assert [s["id"] for s in a.get("/api/history").json()["sessions"]] == [sid_a]
    assert [s["id"] for s in b.get("/api/history").json()["sessions"]] == [sid_b]
    assert [s["id"] for s in a.get("/api/sessions").json()] == [sid_a]

    assert a.get(f"/api/sessions/{sid_a}").status_code == 200
    assert a.get(f"/api/sessions/{sid_a}/audio").status_code == 200
    assert b.get(f"/api/sessions/{sid_a}").status_code == 404
    assert b.get(f"/api/sessions/{sid_a}/audio").status_code == 404
    assert "_owner_id" not in a.get(f"/api/sessions/{sid_a}").json()


def test_no_browser_owner_has_empty_history(tmp_path):
    client = make_client(tmp_path)
    assert client.get("/api/history").json()["sessions"] == []
    assert client.get("/api/sessions").json() == []


def test_legacy_unowned_sessions_remain_directly_accessible_but_not_in_history(tmp_path):
    store = SessionStore(str(tmp_path))
    legacy = {
        "id": "legacy",
        "created_at": "2026-10-01T00:00:00+00:00",
        "question": "old link",
        "scenario": "speech",
        "duration_s": 1,
        "stats": {},
        "moments": [],
    }
    store.save(legacy, wav_bytes())
    client = make_client(tmp_path)

    assert client.get("/api/history").json()["sessions"] == []
    assert client.get("/api/sessions/legacy").status_code == 200
    assert client.get("/api/sessions/legacy/audio").status_code == 200


def test_history_metrics_exact_missing_and_zero_values():
    session = build_history_session(
        {
            "id": "s1",
            "created_at": "2026-10-04T12:00:00+00:00",
            "question": "q",
            "scenario": "speech",
            "duration_s": 12,
            "stats": {"word_count": 20, "filler_count": 2, "net_wpm": 120, "top_crutch": {"just": 4}},
            "gaze": {"note_ratio": 0.375, "samples": 24},
            "prosody": {"range_st": 2.75, "monotone": True},
            "moments": [
                {"type": "weak", "detail": "actually"},
                {"type": "weak", "detail": "i mean"},
                {"type": "crutch", "detail": '"actually" 出现 3 次'},
            ],
        }
    )

    assert session.metrics.filler_rate == 10
    assert session.metrics.note_ratio == 37.5
    assert session.metrics.pitch_range == 2.75
    assert session.metrics.net_wpm == 120
    assert session.crutch_counts == {"actually": 1, "i mean": 1, "just": 4}

    missing = build_history_session(
        {
            "id": "s2",
            "created_at": "",
            "question": "",
            "duration_s": 0,
            "stats": {"word_count": 0, "filler_count": 0, "net_wpm": 0},
            "gaze": {"note_ratio": 0, "samples": 0},
            "prosody": {"range_st": 0, "monotone": None},
        }
    )
    assert missing.metrics.filler_rate is None
    assert missing.metrics.note_ratio is None
    assert missing.metrics.pitch_range is None
    assert missing.metrics.net_wpm is None


def test_history_sorted_and_retention_days(tmp_path, monkeypatch):
    monkeypatch.setenv("ELO_RETENTION_DAYS", "21")
    client = make_client(tmp_path)
    first = post_session(client, "first").json()["id"]
    second = post_session(client, "second").json()["id"]

    body = client.get("/api/history").json()
    assert body["retention_days"] == 21
    assert [s["id"] for s in body["sessions"]] == [second, first]


def test_logout_preserves_practice_identity_when_beta_session_clears(tmp_path, monkeypatch):
    monkeypatch.setenv("ELO_BETA_USER", "beta")
    monkeypatch.setenv("ELO_BETA_PASSWORD", "pass")
    monkeypatch.setenv("ELO_SECRET", "test-secret")
    client = TestClient(create_app(asr=FakeASR(), coach=FakeCoach(), data_dir=str(tmp_path)))
    assert client.post("/api/login", json={"username": "beta", "password": "pass"}).status_code == 200
    sid = post_session(client).json()["id"]

    assert client.post("/api/logout").status_code == 200
    assert client.get("/api/history").status_code == 401
    assert client.post("/api/login", json={"username": "beta", "password": "pass"}).status_code == 200
    assert [s["id"] for s in client.get("/api/history").json()["sessions"]] == [sid]


def test_auth_preflight_establishes_one_identity_for_parallel_practices(tmp_path):
    from concurrent.futures import ThreadPoolExecutor

    client = make_client(tmp_path)
    assert client.get("/api/auth/me").status_code == 200
    assert "session" in client.cookies
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda q: post_session(client, q), ["first", "second"]))
    ids = {r.json()["id"] for r in responses}
    assert {s["id"] for s in client.get("/api/history").json()["sessions"]} == ids


def test_summary_does_not_count_crutch_events_twice():
    result = build_history_session({
        "id": "s", "created_at": "", "question": "", "duration_s": 1,
        "stats": {"top_crutch": {"actually": 4}},
        "moments": [{"type": "weak", "detail": "actually"}] * 4
            + [{"type": "crutch", "detail": '"actually" 出现 4 次'}],
    })
    assert result.crutch_counts == {"actually": 4}
