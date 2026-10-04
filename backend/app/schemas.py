"""领域模型：转写词、句子、表达事件、统计与教练报告。"""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel

MomentType = Literal["filler", "elongation", "weak", "pause", "repeat", "opener", "crutch", "gaze"]


class Word(BaseModel):
    text: str
    start: float
    end: float


class Sentence(BaseModel):
    index: int
    start: float
    end: float
    text: str
    words: list[Word]


class Moment(BaseModel):
    """一个可定位的表达事件：时间轴上的一个刻度。"""

    type: MomentType
    start: float
    end: float
    duration: Optional[float] = None
    detail: str = ""
    sentence_index: Optional[int] = None
    word_indexes: Optional[list[int]] = None
    at_boundary: Optional[bool] = None  # pause 专用：是否发生在句子边界（修辞停顿判定用）


class RatePoint(BaseModel):
    t: float
    wpm: float


class PitchPoint(BaseModel):
    t: float
    hz: float


class ProsodyOut(BaseModel):
    """声音表现力汇总：mean_hz 基准音高，range_st 90/10 分位半音跨度。"""

    mean_hz: float
    std_st: float
    range_st: float
    voiced_ratio: float
    monotone: Optional[bool]


class GazeOut(BaseModel):
    """眼神与表情汇总（时序在本机分析，仅回传汇总与时序精简版）。"""

    note_ratio: float
    zones: dict[str, float]
    coverage: int
    fixed_ratio: float
    smile_mean: float
    samples: int


class GazePoint(BaseModel):
    t: float
    pitch: float
    yaw: float
    smile: float
    face: bool


class Stats(BaseModel):
    duration_s: float
    word_count: int
    sentence_count: int
    net_wpm: float
    gross_wpm: float
    filler_count: int
    weak_filler_count: int
    pause_count: int
    pause_total_s: float
    repeat_count: int
    top_crutch: dict[str, int]
    top_openers: dict[str, int]


class StrengthCard(BaseModel):
    quote_en: Optional[str] = None
    quote_time: Optional[float] = None
    why_zh: str


class GrowthCard(BaseModel):
    quote_en: str
    quote_time: Optional[float] = None
    why_zh: str
    fix_en: Optional[str] = None
    fix_zh: Optional[str] = None


class CoachReport(BaseModel):
    source: Literal["llm", "heuristic"]
    summary_zh: list[str]
    strengths: list[StrengthCard]
    growth_areas: list[GrowthCard]
    follow_ups: list[str]


class SessionOut(BaseModel):
    id: str
    created_at: str
    question: str
    scenario: Literal["interview", "speech"] = "interview"
    duration_s: float
    audio_url: str
    sentences: list[Sentence]
    moments: list[Moment]
    stats: Stats
    rate_series: list[RatePoint]
    prosody: ProsodyOut
    pitch_series: list[PitchPoint]
    gaze: Optional[GazeOut] = None
    gaze_series: list[GazePoint] = []
    coach: CoachReport
    coach_pending: bool = False  # True = 深度点评后台生成中，当前为规则点评
    asr_model: str


class HistoryMetrics(BaseModel):
    filler_rate: Optional[float] = None
    note_ratio: Optional[float] = None
    pitch_range: Optional[float] = None
    net_wpm: Optional[float] = None


class HistorySession(BaseModel):
    id: str
    created_at: str
    question: str
    scenario: Literal["interview", "speech"] = "speech"
    duration_s: float
    metrics: HistoryMetrics
    crutch_counts: dict[str, int]


class HistoryOut(BaseModel):
    sessions: list[HistorySession]
    retention_days: int
