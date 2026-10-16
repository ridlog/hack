"""两阶段点评测试：LLM 慢速生成转后台，立即返回规则点评，轮询后替换。"""

import time

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


class FakeASR:
    model_name = "fake"

    def transcribe(self, path):
        from app.schemas import Word

        return [Word(text="Hi.", start=0.0, end=0.3)]


def slow_llm_coach(delay: float, fail: bool = False):
    from app.schemas import CoachReport

    class SlowLLM:
        slow = True

        def coach(self, question, sentences, stats, moments, scenario="interview", gaze=None):
            time.sleep(delay)
            if fail:
                raise RuntimeError("LLM 挂了")
            return CoachReport(
                source="llm", summary_zh=["深度"], strengths=[], growth_areas=[],
                follow_ups=["q1", "q2", "q3"],
            )

    return SlowLLM()


def fast_coach():
    from app.schemas import CoachReport

    class Fast:
        slow = False

        def coach(self, question, sentences, stats, moments):
            return CoachReport(
                source="heuristic", summary_zh=["规则"], strengths=[], growth_areas=[],
                follow_ups=["a", "b", "c"],
            )

    return Fast()


def wav_bytes():
    import io
    import wave

    buf = io.BytesIO()
    with wave.open(buf, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(16000)
        f.writeframes(b"\x00\x00" * 1600)
    return buf.getvalue()


def post_session(client):
    return client.post(
        "/api/sessions",
        files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
        data={"question": "q"},
    )


def test_fast_coach_no_pending(tmp_path, monkeypatch):
    monkeypatch.delenv("ELO_SECRET", raising=False)
    client = TestClient(create_app(asr=FakeASR(), coach=fast_coach(), data_dir=str(tmp_path)))
    client.post("/api/login", json={"username": "x", "password": "y"})  # 无门禁时也应通过
    r = post_session(client)
    assert r.status_code == 200
    assert r.json()["coach_pending"] is False
    assert r.json()["coach"]["source"] == "heuristic"


def test_slow_coach_returns_heuristic_first_then_llm(tmp_path, monkeypatch):
    monkeypatch.delenv("ELO_SECRET", raising=False)
    client = TestClient(create_app(asr=FakeASR(), coach=slow_llm_coach(0.4), data_dir=str(tmp_path)))
    r = post_session(client)
    assert r.status_code == 200
    body = r.json()
    sid = body["id"]
    # 立即返回的是规则点评 + pending 标记
    assert body["coach_pending"] is True
    assert body["coach"]["source"] == "heuristic"

    # 轮询：LLM 完成后替换
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        data = client.get(f"/api/sessions/{sid}").json()
        if not data["coach_pending"]:
            break
        time.sleep(0.1)
    assert data["coach_pending"] is False
    assert data["coach"]["source"] == "llm"
    assert data["coach"]["summary_zh"] == ["深度"]


def test_slow_coach_failure_keeps_heuristic(tmp_path, monkeypatch):
    monkeypatch.delenv("ELO_SECRET", raising=False)
    client = TestClient(create_app(asr=FakeASR(), coach=slow_llm_coach(0.2, fail=True), data_dir=str(tmp_path)))
    r = post_session(client)
    sid = r.json()["id"]
    assert r.json()["coach_pending"] is True
    deadline = time.monotonic() + 3
    data = None
    while time.monotonic() < deadline:
        data = client.get(f"/api/sessions/{sid}").json()
        if not data["coach_pending"]:
            break
        time.sleep(0.1)
    assert data["coach_pending"] is False
    assert data["coach"]["source"] == "heuristic"  # 兜底保留


def test_chinese_llm_feedback_falls_back_to_english(tmp_path):
    import json
    import httpx
    from app.llm import LLMCoach

    def handler(request):
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({
            "summary_zh": ["中文反馈"], "strengths": [], "growth_areas": [], "follow_ups": []
        })}}]})

    coach = LLMCoach(api_key="test", base_url="https://test.invalid", transport=httpx.MockTransport(handler))
    client = TestClient(create_app(asr=FakeASR(), coach=coach, data_dir=str(tmp_path)))
    response = post_session(client)
    assert response.status_code == 200
    sid = response.json()["id"]
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        data = client.get(f"/api/sessions/{sid}").json()
        if not data["coach_pending"]:
            break
        time.sleep(0.01)
    assert data["coach_pending"] is False
    assert data["coach"]["source"] == "heuristic"
    assert data["coach"]["summary_zh"]
    assert not any("\u4e00" <= char <= "\u9fff" for char in json.dumps(data["coach"], ensure_ascii=False))
