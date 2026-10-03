"""并发行为测试：慢请求不得阻塞其他请求；LLM 后台有并发上限；保留策略清理旧会话。"""

import io
import json
import os
import threading
import time
import wave

from fastapi.testclient import TestClient

from app.main import create_app
from app.store import SessionStore


class SlowASR:
    model_name = "fake"

    def transcribe(self, path):
        time.sleep(0.8)  # 模拟 AssemblyAI 排队
        from app.schemas import Word

        return [Word(text="Hi.", start=0.0, end=0.3)]


class FakeCoach:
    def coach(self, question, sentences, stats, moments, scenario="interview", gaze=None):
        from app.schemas import CoachReport

        return CoachReport(
            source="heuristic", summary_zh=[], strengths=[], growth_areas=[], follow_ups=["a", "b", "c"]
        )


def wav_bytes():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(16000)
        f.writeframes(b"\x00\x00" * 1600)
    return buf.getvalue()


def make_client(tmp_path):
    return TestClient(create_app(asr=SlowASR(), coach=FakeCoach(), data_dir=str(tmp_path)))


def test_slow_upload_does_not_block_other_requests(tmp_path):
    client = make_client(tmp_path)
    results = []

    def slow_post():
        results.append(
            client.post(
                "/api/sessions",
                files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
                data={"question": "q"},
            ).status_code
        )

    t = threading.Thread(target=slow_post)
    t.start()
    time.sleep(0.2)  # 让慢请求先进入处理
    t0 = time.monotonic()
    r = client.get("/api/health")
    health_elapsed = time.monotonic() - t0
    t.join()
    assert results == [200]
    assert r.status_code == 200
    assert health_elapsed < 0.5, f"健康检查被阻塞 {health_elapsed:.2f}s——事件循环被同步调用冻结"


def test_concurrent_uploads_run_in_parallel(tmp_path):
    client = make_client(tmp_path)
    results = []
    t0 = time.monotonic()

    def post():
        results.append(
            client.post(
                "/api/sessions",
                files={"audio": ("a.wav", wav_bytes(), "audio/wav")},
                data={"question": "q"},
            ).status_code
        )

    threads = [threading.Thread(target=post) for _ in range(3)]
    for th in threads:
        th.start()
    for th in threads:
        th.join()
    elapsed = time.monotonic() - t0
    assert results == [200, 200, 200]
    assert elapsed < 2.0, f"3 个 0.8s 的并发上传耗时 {elapsed:.2f}s——疑似串行（≥2.4s）"


def test_login_rate_limit_after_repeated_failures(tmp_path, monkeypatch):
    monkeypatch.delenv("ELO_SECRET", raising=False)
    monkeypatch.setenv("ELO_BETA_USER", "beta")
    monkeypatch.setenv("ELO_BETA_PASSWORD", "right-pass")
    client = TestClient(create_app(asr=SlowASR(), coach=FakeCoach(), data_dir=str(tmp_path)))
    for _ in range(5):
        assert client.post("/api/login", json={"username": "beta", "password": "wrong"}).status_code == 401
    # 第 6 次：即使密码正确也拒绝
    assert client.post("/api/login", json={"username": "beta", "password": "right-pass"}).status_code == 429


def test_store_retention_drops_old_and_excess(tmp_path):
    store = SessionStore(str(tmp_path))

    def mk(sid, created_at, age_days):
        session = {"id": sid, "created_at": created_at, "question": "q", "duration_s": 1,
                   "sentences": [], "moments": [], "stats": {}, "rate_series": [],
                   "prosody": {}, "pitch_series": [], "gaze_series": []}
        store.save(session, b"\x00")
        path = tmp_path / f"{sid}.json"
        old = time.time() - age_days * 86400
        os.utime(path, (old, old))

    mk("old-1", "2026-01-01T00:00:00+00:00", 30)
    mk("new-1", "2026-10-01T00:00:00+00:00", 0)
    mk("new-2", "2026-10-02T00:00:00+00:00", 0)
    mk("new-3", "2026-10-03T00:00:00+00:00", 0)

    store.retention(max_keep=2, max_age_days=14)
    ids = store.list_ids()
    assert "old-1" not in ids  # 超龄清除
    assert "new-1" not in ids  # 超出保留数，最旧的先删
    assert set(ids) == {"new-2", "new-3"}
    assert not os.path.exists(tmp_path / "old-1.wav")  # 音频一并清理
