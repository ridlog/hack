"""会话存储：JSON + 原始音频落盘。"""

from __future__ import annotations

import json
import os
import time
from typing import Any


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
        try:
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, json.JSONDecodeError):
            return None
        return data if isinstance(data, dict) else None

    def audio_path(self, sid: str) -> str | None:
        path = self._audio_path(sid)
        return path if os.path.exists(path) else None

    def list_ids(self) -> list[str]:
        return [f[:-5] for f in os.listdir(self.root) if f.endswith(".json")]

    def list_data(self, owner_id: str | None = None) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for sid in self.list_ids():
            data = self.get(sid)
            if not data:
                continue
            if owner_id is not None and data.get("_owner_id") != owner_id:
                continue
            items.append(data)
        items.sort(key=lambda x: str(x.get("created_at", "")), reverse=True)
        return items

    def list_sessions(self, owner_id: str | None = None) -> list[dict]:
        items = []
        for data in self.list_data(owner_id=owner_id):
            items.append(
                {
                    "id": data.get("id", ""),
                    "created_at": data.get("created_at", ""),
                    "question": data.get("question", ""),
                    "scenario": data.get("scenario", "speech"),
                    "duration_s": data.get("duration_s", 0),
                }
            )
        return items

    def retention(self, max_keep: int, max_age_days: float) -> int:
        """删除超龄与超额的会话（JSON+音频成对），返回删除数。按文件修改时间判断新旧。"""
        entries = []
        for f in os.listdir(self.root):
            if not f.endswith(".json"):
                continue
            path = os.path.join(self.root, f)
            entries.append((os.path.getmtime(path), f[:-5]))
        entries.sort(reverse=True)  # 新的在前

        cutoff = time.time() - max_age_days * 86400
        removed = 0
        for rank, (mtime, sid) in enumerate(entries):
            if rank < max_keep and mtime >= cutoff:
                continue
            for ext in (".json", ".wav"):
                path = os.path.join(self.root, sid + ext)
                if os.path.exists(path):
                    try:
                        os.remove(path)
                    except OSError:
                        pass
            removed += 1
        return removed
