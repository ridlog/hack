"""会话存储：JSON + 原始音频落盘。"""

from __future__ import annotations

import json
import os


class SessionStore:
    def __init__(self, root: str):
        self.root = root
        os.makedirs(root, exist_ok=True)

    def _json_path(self, sid: str) -> str:
        return os.path.join(self.root, f"{sid}.json")

    def _audio_path(self, sid: str) -> str:
        return os.path.join(self.root, f"{sid}.wav")

    def save(self, session: dict, audio_bytes: bytes) -> None:
        sid = session["id"]
        # 先写临时文件再原子替换，避免后台线程更新 coach 时读到半截 JSON
        json_path = self._json_path(sid)
        tmp_path = json_path + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(session, f, ensure_ascii=False)
        os.replace(tmp_path, json_path)
        with open(self._audio_path(sid), "wb") as f:
            f.write(audio_bytes)

    def get(self, sid: str) -> dict | None:
        path = self._json_path(sid)
        if not os.path.exists(path):
            return None
        with open(path, encoding="utf-8") as f:
            return json.load(f)

    def audio_path(self, sid: str) -> str | None:
        path = self._audio_path(sid)
        return path if os.path.exists(path) else None

    def list_ids(self) -> list[str]:
        return [f[:-5] for f in os.listdir(self.root) if f.endswith(".json")]

    def list_sessions(self) -> list[dict]:
        items = []
        for sid in self.list_ids():
            data = self.get(sid) or {}
            items.append(
                {
                    "id": sid,
                    "created_at": data.get("created_at", ""),
                    "question": data.get("question", ""),
                    "duration_s": data.get("duration_s", 0),
                }
            )
        items.sort(key=lambda x: x["created_at"], reverse=True)
        return items
