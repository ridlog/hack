"""AssemblyAI Universal 云端 ASR provider。

价值点：`disfluencies: "keep"` 让 um/uh 留在转写里（本地 whisper 会吞），且其词级
时间戳专门在含填充词的片段上做过对齐训练——与本产品的停顿/填充词检测互补。

契约与其他 provider 一致：transcribe(path) -> list[Word]（秒）。
流程：POST /v2/upload → POST /v2/transcript → 轮询 GET /v2/transcript/{id}。
"""

from __future__ import annotations

import os
import time

import httpx

from app.schemas import Word

_DEFAULT_BASE = "https://api.assemblyai.com"


class AssemblyAIError(Exception):
    pass


class AssemblyAIASR:
    def __init__(
        self,
        api_key: str | None = None,
        speech_model: str | None = None,
        language: str | None = None,
        base_url: str | None = None,
        transport: httpx.BaseTransport | None = None,
        timeout: float = 60.0,
        poll_interval: float = 1.0,
        max_wait: float = 120.0,
    ):
        self.api_key = api_key or os.environ.get("ASSEMBLYAI_API_KEY", "")
        if not self.api_key:
            raise AssemblyAIError("ASSEMBLYAI_API_KEY 未设置（或显式传入 api_key）")
        # speech_model 已弃用单数参数；API 要求复数数组形式。
        # 默认 universal-3-5-pro：最高精度（实测填充词保留与标点显著优于 universal-2），
        # 注意它仅覆盖 18 语种，中文/粤语接入时切回 universal-2（ELO_AAI_MODEL）。
        self.speech_model = speech_model or os.environ.get("ELO_AAI_MODEL", "universal-3-5-pro")
        self.language = language or os.environ.get("ELO_AAI_LANGUAGE", "en")
        self.model_name = f"assemblyai:{self.speech_model}"
        self.poll_interval = poll_interval
        self.max_wait = max_wait
        self._client = httpx.Client(
            base_url=(base_url or _DEFAULT_BASE).rstrip("/"),
            headers={"authorization": self.api_key},
            transport=transport,
            timeout=timeout,
        )

    def transcribe(self, path: str) -> list[Word]:
        with open(path, "rb") as f:
            audio = f.read()
        transcript_id = self._create(self._upload(audio))
        data = self._wait(transcript_id)
        if data.get("status") == "error":
            raise AssemblyAIError(f"AssemblyAI 转写失败: {data.get('error')}")
        words: list[Word] = []
        for w in data.get("words") or []:
            text = (w.get("text") or "").strip()
            if not text:
                continue
            start = round(w.get("start", 0) / 1000.0, 3)
            end = max(round(w.get("end", 0) / 1000.0, 3), start + 0.01)
            words.append(Word(text=text, start=start, end=end))
        return words

    def _upload(self, audio: bytes) -> str:
        resp = self._client.post("/v2/upload", content=audio)
        if resp.status_code >= 400:
            raise AssemblyAIError(f"上传失败 {resp.status_code}: {resp.text[:200]}")
        return resp.json()["upload_url"]

    def _create(self, audio_url: str) -> str:
        body = {
            "audio_url": audio_url,
            "language_code": self.language,
            "speech_models": [self.speech_model],
            # 实测（2026-10）：disfluencies 是布尔值，true = 保留 um/uh
            "disfluencies": True,
            "punctuate": True,
        }
        resp = self._client.post("/v2/transcript", json=body)
        if resp.status_code == 400 and "disfluencies" in resp.text:
            # 旧版 API 尚无 disfluencies 参数时回退到 filler_words
            body.pop("disfluencies")
            body["filler_words"] = True
            resp = self._client.post("/v2/transcript", json=body)
        if resp.status_code >= 400:
            raise AssemblyAIError(f"创建转写失败 {resp.status_code}: {resp.text[:300]}")
        return resp.json()["id"]

    def _wait(self, transcript_id: str) -> dict:
        deadline = time.monotonic() + self.max_wait
        while time.monotonic() < deadline:
            resp = self._client.get(f"/v2/transcript/{transcript_id}")
            if resp.status_code >= 400:
                raise AssemblyAIError(f"轮询失败 {resp.status_code}: {resp.text[:200]}")
            data = resp.json()
            if data.get("status") in ("completed", "error"):
                return data
            time.sleep(self.poll_interval)
        raise AssemblyAIError("AssemblyAI 转写超时")
