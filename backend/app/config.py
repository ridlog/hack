"""极简 .env 加载（无第三方依赖）。

约定：`backend/.env` 存放本机私密配置（已被 .gitignore 排除），
`backend/.env.example` 是入库模板。已有环境变量优先于文件值（shell 可覆盖）。
"""

from __future__ import annotations

import os
from pathlib import Path

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"  # backend/.env


def load_env(path: Path | None = None) -> list[str]:
    """解析 KEY=VALUE 行，返回本次加载的 key 列表。空行/#注释跳过，去引号，不覆盖已有变量。"""
    env_path = path or _ENV_PATH
    if not env_path.exists():
        return []
    loaded: list[str] = []
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if not key:
            continue
        if key not in os.environ:
            os.environ[key] = value
            loaded.append(key)
    return loaded
