"""elo · 面试表达教练 — API 入口。

开发运行：uvicorn app.main:create_app --factory --port 8000
"""

from __future__ import annotations

import datetime
import json
import os
import secrets
import threading
import time
import uuid

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.sessions import SessionMiddleware
from starlette.responses import JSONResponse

from app.analysis.engine import analyze
from app.asr import get_asr
from app.config import load_env
from app.history import build_history_sessions, public_session
from app.llm import HeuristicCoach, build_coach
from app.schemas import GazePoint, HistoryOut, PitchPoint, ProsodyOut, SessionOut
from app.store import SessionStore

_DEFAULT_DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
_FRONTEND_DIST = os.path.abspath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "frontend", "dist")
)


class LoginIn(BaseModel):
    username: str
    password: str


class BetaGateMiddleware(BaseHTTPMiddleware):
    """内测门禁：设置 ELO_BETA_USER/PASSWORD 后生效。

    策略：页面（SPA）始终放行，由前端在收到 401 时展示登录页；
    /api/* 除白名单（health/login/auth/me）外一律要求已登录。
    """

    OPEN_PATHS = ("/api/health", "/api/login", "/api/auth/me")

    async def dispatch(self, request, call_next):
        path = request.url.path
        if path in self.OPEN_PATHS or request.session.get("beta") == "ok":
            return await call_next(request)
        if path.startswith("/api/"):
            return JSONResponse({"detail": "Please sign in with your beta account."}, status_code=401)
        return await call_next(request)


_LLM_SLOTS = threading.BoundedSemaphore(3)
_OWNER_KEY = "practice_owner"


def _owner(request: Request) -> str | None:
    owner = request.session.get(_OWNER_KEY)
    return owner if isinstance(owner, str) and owner else None


def _ensure_owner(request: Request) -> str:
    owner = _owner(request)
    if owner:
        return owner
    owner = secrets.token_urlsafe(24)
    request.session[_OWNER_KEY] = owner
    return owner


def _owned_or_legacy(data: dict, owner: str | None) -> bool:
    existing = data.get("_owner_id")
    if existing is None:
        return True
    return bool(owner and existing == owner)


def create_app(asr=None, coach=None, data_dir: str | None = None) -> FastAPI:
    load_env()  # backend/.env（若有）：本机私密配置，shell 已有变量优先
    store = SessionStore(os.path.abspath(data_dir or os.environ.get("ELO_DATA_DIR") or _DEFAULT_DATA))
    asr = asr or get_asr()
    coach = coach or build_coach()
    heuristic = HeuristicCoach()
    beta_user = os.environ.get("ELO_BETA_USER", "")
    beta_password = os.environ.get("ELO_BETA_PASSWORD", "")
    beta_enabled = bool(beta_user and beta_password)

    app = FastAPI(title="elo · Communication Coach", docs_url="/api/docs")
    # 顺序很重要：starlette add_middleware 是前插，后加的在外层。
    # Session 必须在 BetaGate 外层先解析 cookie，BetaGate 才能读到 session。
    if beta_enabled:
        app.add_middleware(BetaGateMiddleware)
    app.add_middleware(SessionMiddleware, secret_key=os.environ.get("ELO_SECRET") or secrets.token_hex(32))

    login_failures: dict[str, list[float]] = {}

    @app.post("/api/login")
    def login(body: LoginIn, request: Request):
        if not beta_enabled:
            _ensure_owner(request)
            return {"ok": True}
        ip = request.client.host if request.client else "?"
        now = time.monotonic()
        attempts = [ts for ts in login_failures.get(ip, []) if now - ts < 600]
        login_failures[ip] = attempts
        if len(attempts) >= 5:
            raise HTTPException(status_code=429, detail="Too many attempts. Please try again in 10 minutes.")
        if body.username == beta_user and body.password == beta_password:
            login_failures.pop(ip, None)
            request.session["beta"] = "ok"
            _ensure_owner(request)
            return {"ok": True}
        attempts.append(now)
        raise HTTPException(status_code=401, detail="Incorrect username or password.")

    @app.post("/api/logout")
    async def logout(request: Request):
        owner = _owner(request)
        request.session.clear()
        if owner:
            request.session[_OWNER_KEY] = owner
        return {"ok": True}

    @app.get("/api/auth/me")
    def me(request: Request):
        if (not beta_enabled) or request.session.get("beta") == "ok":
            _ensure_owner(request)
        return {
            "beta_required": beta_enabled,
            "authed": (not beta_enabled) or request.session.get("beta") == "ok",
        }

    @app.get("/api/health")
    def health():
        return {"ok": True, "asr": asr.model_name}

    @app.post("/api/sessions")
    def create_session(
        request: Request,
        audio: UploadFile = File(...),
        question: str = Form(default="Tell us about your best project this semester."),
        scenario: str = Form(default="speech"),
        gaze: str = Form(default=""),
    ):
        if scenario not in ("interview", "speech"):
            raise HTTPException(status_code=422, detail="Scenario must be interview or speech.")
        owner = _ensure_owner(request)
        audio_bytes = audio.file.read()
        sid = uuid.uuid4().hex[:12]
        audio_path = os.path.join(store.root, f"{sid}.wav")
        with open(audio_path, "wb") as f:
            f.write(audio_bytes)

        from app.analysis.gaze import analyze_gaze

        gaze_raw: list[dict] = []
        if gaze:
            try:
                parsed = json.loads(gaze)
                gaze_raw = parsed if isinstance(parsed, list) else []
            except ValueError:
                gaze_raw = []  # 容错：时序格式坏就当没拍
        gaze = analyze_gaze(gaze_raw)

        try:
            words = asr.transcribe(audio_path)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Transcription failed. Please try again later ({type(exc).__name__}).") from exc
        result = analyze(words, scenario=scenario)
        from app.analysis.prosody import analyze_prosody

        prosody = analyze_prosody(audio_path)
        # gaze 的低头段并入会话时刻轴（与语音事件同一时间轴呈现）
        result.moments = sorted(
            result.moments + gaze["moments"], key=lambda m: m.start
        )

        # 两阶段返回：LLM（slow）绝不在请求路径上调用——先返回规则点评让用户
        # 立即看到转写与卡壳分析，深度点评后台生成后替换。
        if getattr(coach, "slow", False):
            report = heuristic.coach(
                question=question,
                sentences=result.sentences,
                stats=result.stats,
                moments=result.moments,
                scenario=scenario,
            )
            pending = True
        else:
            try:
                report = coach.coach(
                    question=question,
                    sentences=result.sentences,
                    stats=result.stats,
                    moments=result.moments,
                    scenario=scenario,
                    gaze=gaze["summary"],
                )
            except Exception:
                report = heuristic.coach(
                    question=question,
                    sentences=result.sentences,
                    stats=result.stats,
                    moments=result.moments,
                    scenario=scenario,
                    gaze=gaze["summary"],
                )
            pending = False

        session = SessionOut(
            id=sid,
            created_at=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="microseconds"),
            question=question,
            scenario=scenario,
            duration_s=result.stats.duration_s,
            audio_url=f"/api/sessions/{sid}/audio",
            sentences=result.sentences,
            moments=result.moments,
            stats=result.stats,
            rate_series=result.rate_series,
            prosody=ProsodyOut(**{k: v for k, v in prosody.items() if k != "series"}),
            pitch_series=[PitchPoint(**p) for p in prosody["series"]],
            gaze=gaze["summary"],
            gaze_series=[GazePoint(**s) for s in gaze["series"]],
            coach=report,
            coach_pending=pending,
            asr_model=asr.model_name,
        )
        # 初始落盘必须先于后台线程启动：线程完成时会读-改-写同一份 JSON，
        # 若线程先于初始保存完成，更新会被初始保存覆盖（真实踩过的竞态）。
        data = session.model_dump(mode="json")
        data["_owner_id"] = owner
        store.save(data, audio_bytes)

        # 磁盘保留策略：会话/音频只留最近 N 条且不超龄（磁盘有限的 VPS 上防止慢性膨胀）
        try:
            store.retention(
                max_keep=int(os.environ.get("ELO_MAX_SESSIONS", "300")),
                max_age_days=float(os.environ.get("ELO_RETENTION_DAYS", "14")),
            )
        except OSError:
            pass

        if pending:

            def _finish_deep_coach():
                try:
                    with _LLM_SLOTS:
                        final = coach.coach(
                            question=question,
                            sentences=result.sentences,
                            stats=result.stats,
                            moments=result.moments,
                            scenario=scenario,
                            gaze=gaze["summary"],
                        )
                except Exception:
                    final = report  # LLM 失败保留规则点评兜底
                data = store.get(sid)
                if data is not None:
                    data["coach"] = final.model_dump(mode="json")
                    data["coach_pending"] = False
                    store.save(data, audio_bytes)

            threading.Thread(target=_finish_deep_coach, daemon=True).start()
        return session

    @app.get("/api/sessions")
    def list_sessions(request: Request):
        owner = _owner(request)
        if not owner:
            return []
        return store.list_sessions(owner_id=owner)

    @app.get("/api/history", response_model=HistoryOut)
    def history(request: Request):
        owner = _owner(request)
        retention_days = int(float(os.environ.get("ELO_RETENTION_DAYS", "14")))
        if not owner:
            return HistoryOut(sessions=[], retention_days=retention_days)
        return HistoryOut(
            sessions=build_history_sessions(store.list_data(owner_id=owner)),
            retention_days=retention_days,
        )

    @app.get("/api/sessions/{sid}")
    def get_session(sid: str, request: Request):
        data = store.get(sid)
        if data is None:
            raise HTTPException(status_code=404, detail="session not found")
        if not _owned_or_legacy(data, _owner(request)):
            raise HTTPException(status_code=404, detail="session not found")
        return public_session(data)

    @app.get("/api/sessions/{sid}/audio")
    def get_audio(sid: str, request: Request):
        data = store.get(sid)
        if data is None or not _owned_or_legacy(data, _owner(request)):
            raise HTTPException(status_code=404, detail="audio not found")
        path = store.audio_path(sid)
        if path is None:
            raise HTTPException(status_code=404, detail="audio not found")
        return FileResponse(path, media_type="audio/wav")

    if os.path.isdir(_FRONTEND_DIST):
        assets_dir = os.path.join(_FRONTEND_DIST, "assets")
        if os.path.isdir(assets_dir):
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str):
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="not found")
            candidate = os.path.join(_FRONTEND_DIST, full_path)
            if full_path and os.path.isfile(candidate):
                return FileResponse(candidate)
            # 入口 HTML 禁缓存：带 hash 的 assets 长缓存，index.html 必须每次回源，
            # 否则发新版后浏览器拿旧 bundle（已在本地真实踩坑）。
            return FileResponse(
                os.path.join(_FRONTEND_DIST, "index.html"),
                headers={"Cache-Control": "no-cache"},
            )

    return app
