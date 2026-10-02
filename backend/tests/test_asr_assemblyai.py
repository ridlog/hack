"""AssemblyAI provider 测试：MockTransport 模拟 上传→建任务→轮询 全流程。"""

import httpx
import pytest

from app.asr import get_asr
from app.asr_assemblyai import AssemblyAIASR, AssemblyAIError


def make_client(handler, **kwargs):
    return AssemblyAIASR(api_key="test-key", transport=httpx.MockTransport(handler), **kwargs)


@pytest.fixture
def audio_file(tmp_path):
    p = tmp_path / "audio.wav"
    p.write_bytes(b"fake-audio-bytes")
    return str(p)


def _ok_upload(request):
    assert request.headers["authorization"] == "test-key"
    return httpx.Response(200, json={"upload_url": "https://mock/upload/123"})


def test_happy_path_returns_words_with_seconds(audio_file):
    created = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v2/upload":
            return _ok_upload(request)
        if request.url.path == "/v2/transcript":
            created["count"] += 1
            return httpx.Response(200, json={"id": "t1", "status": "queued"})
        if request.url.path == "/v2/transcript/t1":
            return httpx.Response(
                200,
                json={
                    "status": "completed",
                    "words": [
                        {"text": "Um,", "start": 120, "end": 480},
                        {"text": "hello.", "start": 600, "end": 950},
                    ],
                },
            )
        return httpx.Response(404)

    words = make_client(handler, poll_interval=0.0).transcribe(audio_file)
    assert [w.text for w in words] == ["Um,", "hello."]
    assert abs(words[0].start - 0.12) < 1e-6
    assert abs(words[0].end - 0.48) < 1e-6
    assert words[1].end >= words[1].start


def test_request_body_asks_to_keep_disfluencies(audio_file):
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v2/upload":
            return _ok_upload(request)
        if request.url.path == "/v2/transcript":
            seen["body"] = request.read().decode()
            return httpx.Response(200, json={"id": "t1", "status": "queued"})
        if request.url.path == "/v2/transcript/t1":
            return httpx.Response(200, json={"status": "completed", "words": []})
        return httpx.Response(404)

    make_client(handler, poll_interval=0.0).transcribe(audio_file)
    assert '"disfluencies":true' in seen["body"].replace(" ", "")
    assert '"speech_models": ["universal-3-5-pro"]' in seen["body"].replace(" ", "").replace('"speech_models":["universal-3-5-pro"]', '"speech_models": ["universal-3-5-pro"]')


def test_speech_model_configurable(audio_file):
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v2/upload":
            return _ok_upload(request)
        if request.url.path == "/v2/transcript":
            seen["body"] = request.read().decode()
            return httpx.Response(200, json={"id": "t1", "status": "queued"})
        if request.url.path == "/v2/transcript/t1":
            return httpx.Response(200, json={"status": "completed", "words": []})
        return httpx.Response(404)

    make_client(handler, poll_interval=0.0, speech_model="universal-3-5-pro").transcribe(audio_file)
    assert '"speech_models": ["universal-3-5-pro"]' in seen["body"].replace(" ", "").replace('"speech_models":["universal-3-5-pro"]', '"speech_models": ["universal-3-5-pro"]')


def test_api_error_body_is_surfaced(audio_file):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v2/upload":
            return _ok_upload(request)
        if request.url.path == "/v2/transcript":
            return httpx.Response(400, json={"error": "The speech_model parameter is deprecated."})
        return httpx.Response(404)

    with pytest.raises(AssemblyAIError, match="deprecated"):
        make_client(handler, poll_interval=0.0).transcribe(audio_file)


def test_fallback_to_filler_words_on_legacy_api(audio_file):
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v2/upload":
            return _ok_upload(request)
        if request.url.path == "/v2/transcript":
            seen.setdefault("bodies", []).append(request.read().decode())
            if len(seen["bodies"]) == 1:
                return httpx.Response(400, json={"error": "disfluencies is not a valid parameter"})
            return httpx.Response(200, json={"id": "t1", "status": "queued"})
        if request.url.path == "/v2/transcript/t1":
            return httpx.Response(200, json={"status": "completed", "words": []})
        return httpx.Response(404)

    make_client(handler, poll_interval=0.0).transcribe(audio_file)
    assert "disfluencies" in seen["bodies"][0]
    assert '"filler_words": true' in seen["bodies"][1].replace(" ", "").replace('"filler_words":true', '"filler_words": true')


def test_error_status_raises(audio_file):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v2/upload":
            return _ok_upload(request)
        if request.url.path == "/v2/transcript":
            return httpx.Response(200, json={"id": "t1", "status": "queued"})
        if request.url.path == "/v2/transcript/t1":
            return httpx.Response(200, json={"status": "error", "error": "audio decode failed"})
        return httpx.Response(404)

    with pytest.raises(AssemblyAIError):
        make_client(handler, poll_interval=0.0).transcribe(audio_file)


def test_poll_timeout_raises(monkeypatch, audio_file):
    monkeypatch.setattr("time.sleep", lambda *_: None)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v2/upload":
            return _ok_upload(request)
        if request.url.path == "/v2/transcript":
            return httpx.Response(200, json={"id": "t1", "status": "queued"})
        if request.url.path == "/v2/transcript/t1":
            return httpx.Response(200, json={"status": "processing"})
        return httpx.Response(404)

    with pytest.raises(AssemblyAIError, match="超时"):
        make_client(handler, poll_interval=0.0, max_wait=0.05).transcribe(audio_file)


def test_missing_key_raises(monkeypatch):
    monkeypatch.delenv("ASSEMBLYAI_API_KEY", raising=False)
    with pytest.raises(AssemblyAIError, match="ASSEMBLYAI_API_KEY"):
        AssemblyAIASR(api_key="", transport=httpx.MockTransport(lambda r: httpx.Response(200)))


def test_get_asr_routes_by_provider(monkeypatch):
    monkeypatch.setenv("ASSEMBLYAI_API_KEY", "k")
    monkeypatch.setenv("ELO_ASR_PROVIDER", "assemblyai")
    asr = get_asr()
    assert type(asr).__name__ == "AssemblyAIASR"

    monkeypatch.setenv("ELO_ASR_PROVIDER", "local")
    assert type(get_asr()).__name__ == "FasterWhisperASR"

    monkeypatch.setenv("ELO_FAKE_ASR", "1")
    assert type(get_asr()).__name__ == "FakeASR"
