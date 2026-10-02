"""elo · 面试表达教练 — API 入口。

开发运行：uvicorn app.main:create_app --factory --port 8000
"""

from __future__ import annotations

import datetime
import os
import uuid

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.analysis.engine import analyze
from app.asr import get_asr
from app.config import load_env
from app.llm import HeuristicCoach, build_coach
from app.schemas import SessionOut
from app.store import SessionStore

_DEFAULT_DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
_FRONTEND_DIST = os.path.abspath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "frontend", "dist")
)


def create_app(asr=None, coach=None, data_dir: str | None = None) -> FastAPI:
    load_env()  # backend/.env（若有）：本机私密配置，shell 已有变量优先
    store = SessionStore(os.path.abspath(data_dir or os.environ.get("ELO_DATA_DIR") or _DEFAULT_DATA))
    asr = asr or get_asr()
    coach = coach or build_coach()
    heuristic = HeuristicCoach()

    app = FastAPI(title="elo · 面试表达教练", docs_url="/api/docs")

    @app.get("/api/health")
    def health():
        return {"ok": True, "asr": asr.model_name}

    @app.post("/api/sessions")
    async def create_session(
        audio: UploadFile = File(...),
        question: str = Form(default="Please introduce yourself briefly."),
    ):
        audio_bytes = await audio.read()
        sid = uuid.uuid4().hex[:12]
        audio_path = os.path.join(store.root, f"{sid}.wav")
        with open(audio_path, "wb") as f:
            f.write(audio_bytes)

        words = asr.transcribe(audio_path)
        result = analyze(words)
        try:
            report = coach.coach(
                question=question,
                sentences=result.sentences,
                stats=result.stats,
                moments=result.moments,
            )
        except Exception:
            report = heuristic.coach(
                question=question,
                sentences=result.sentences,
                stats=result.stats,
                moments=result.moments,
            )

        session = SessionOut(
            id=sid,
            created_at=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            question=question,
            duration_s=result.stats.duration_s,
            audio_url=f"/api/sessions/{sid}/audio",
            sentences=result.sentences,
            moments=result.moments,
            stats=result.stats,
            rate_series=result.rate_series,
            coach=report,
            asr_model=asr.model_name,
        )
        store.save(session.model_dump(mode="json"), audio_bytes)
        return session

    @app.get("/api/sessions")
    def list_sessions():
        return store.list_sessions()

    @app.get("/api/sessions/{sid}")
    def get_session(sid: str):
        data = store.get(sid)
        if data is None:
            raise HTTPException(status_code=404, detail="session not found")
        return data

    @app.get("/api/sessions/{sid}/audio")
    def get_audio(sid: str):
        path = store.audio_path(sid)
        if path is None:
            raise HTTPException(status_code=404, detail="audio not found")
        return FileResponse(path, media_type="audio/wav")

    if os.path.isdir(_FRONTEND_DIST):
        app.mount("/", StaticFiles(directory=_FRONTEND_DIST, html=True), name="static")

    return app
