"""教练层：启发式教练（离线兜底，纯规则、可测试）与 LLM 教练（OpenAI 兼容接口）。"""

from __future__ import annotations

import json
import os
import re
from typing import Optional, Protocol

import httpx

from app.schemas import CoachReport, GazeOut, GrowthCard, Moment, Sentence, Stats, StrengthCard

_WEAK_ENDINGS = re.compile(r"\b(yeah+|yep+|that's all|i don't think|whatever|okay|ok+)\b", re.I)
_INTRO_HINT = re.compile(r"introduc|yourself|自我|介绍", re.I)

_INTRO_FOLLOWUPS = [
    "What drew you to this field in the first place?",
    "Can you walk me through one concrete project you mentioned?",
    "Where do you see yourself in the next two years?",
]
_GENERIC_FOLLOWUPS = [
    "Can you give a specific example with numbers or outcomes?",
    "What was your personal contribution in that situation?",
    "What would you do differently if you did it again?",
]
_SPEECH_FOLLOWUPS = [
    "What is the one takeaway you want the audience to remember?",
    "How would you open the talk differently to hook the audience?",
    "Where do you think the audience might have drifted — and why?",
]


class CoachClient(Protocol):
    def coach(self, question: str, sentences: list[Sentence], stats: Stats | None,
              moments: list[Moment] | None, scenario: str = "interview",
              gaze: "GazeOut | None" = None) -> CoachReport: ...


def _quote_sentence(sentences: list[Sentence], moment: Moment) -> str:
    idx = moment.sentence_index
    if idx is not None and 0 <= idx < len(sentences):
        return sentences[idx].text
    return ""


class HeuristicCoach:
    """无 LLM 时的兜底教练：每条建议必须引用转写原句（quote → why → fix）。"""

    slow = False  # 同步完成，无需后台生成

    def coach(self, question: str, sentences: list[Sentence], stats: Stats,
              moments: list[Moment] | None = None, scenario: str = "interview",
              gaze: GazeOut | None = None) -> CoachReport:
        moments = moments or []
        return CoachReport(
            source="heuristic",
            summary_zh=self._summary(stats),
            strengths=self._strengths(sentences, stats),
            growth_areas=self._growth(sentences, moments),
            follow_ups=self._followups(question, scenario),
        )

    def _strengths(self, sentences: list[Sentence], stats: Stats) -> list[StrengthCard]:
        cards: list[StrengthCard] = []
        if not sentences:
            return cards
        longest = max(sentences, key=lambda s: len(s.words))
        cards.append(
            StrengthCard(
                quote_en=longest.text,
                quote_time=round(longest.start, 2),
                why_zh="全场信息量最大的一句，说得很完整。",
            )
        )
        if 95 <= stats.net_wpm <= 175:
            cards.append(
                StrengthCard(
                    quote_en=longest.text,
                    quote_time=round(longest.start, 2),
                    why_zh=f"净语速 {stats.net_wpm:.0f} 词/分钟，很舒适。",
                )
            )
        if stats.filler_count == 0 and stats.word_count >= 10:
            cards.append(
                StrengthCard(
                    quote_en=sentences[0].text,
                    quote_time=round(sentences[0].start, 2),
                    why_zh="没有填充词，很干净。",
                )
            )
        return cards[:3]

    def _growth(self, sentences: list[Sentence], moments: list[Moment]) -> list[GrowthCard]:
        cards: list[GrowthCard] = []
        if sentences:
            last = sentences[-1]
            if _WEAK_ENDINGS.search(last.text):
                cards.append(
                    GrowthCard(
                        quote_en=last.text,
                        quote_time=round(last.start, 2),
                        why_zh="结尾仓促，语气词收尾。",
                        fix_en="That's a quick snapshot of who I am — happy to dive deeper into any part.",
                        fix_zh="用一句明确的收束句替代语气词结尾。",
                    )
                )
        if len(cards) < 4:
            for m in moments:
                if m.type == "opener":
                    cards.append(
                        GrowthCard(
                            quote_en=_quote_sentence(sentences, m),
                            quote_time=round(m.start, 2),
                            why_zh=f"{m.detail}，句式单一。",
                            fix_en="Vary your openers: 'Additionally…', 'What's more…'.",
                            fix_zh="换用不同的承接词开启句子。",
                        )
                    )
                    break
        if len(cards) < 4:
            for m in moments:
                if m.type == "crutch":
                    cards.append(
                        GrowthCard(
                            quote_en=_quote_sentence(sentences, m),
                            quote_time=round(m.start, 2),
                            why_zh=f"{m.detail}，同一个词用太多次。",
                            fix_en="Swap in alternatives or restructure the sentence.",
                            fix_zh="尝试替换说法或重组句子。",
                        )
                    )
                    break
        if len(cards) < 4:
            pauses = [m for m in moments if m.type == "pause" and (m.duration or 0) >= 2.5]
            if pauses:
                worst = max(pauses, key=lambda m: m.duration or 0)
                cards.append(
                    GrowthCard(
                        quote_en=_quote_sentence(sentences, worst),
                        quote_time=round(worst.start, 2),
                        why_zh=f"这里停了 {worst.duration:.1f} 秒。",
                        fix_en="Use a bridge phrase to buy time: 'Let me put it this way…'.",
                        fix_zh="用过渡句争取思考时间，而不是沉默。",
                    )
                )
        if len(cards) < 4:
            for m in moments:
                if m.type == "repeat":
                    cards.append(
                        GrowthCard(
                            quote_en=_quote_sentence(sentences, m),
                            quote_time=round(m.start, 2),
                            why_zh=f"{m.detail}，同词连用放大紧张感。",
                            fix_en="Pause, breathe, then say the sentence once, slowly.",
                            fix_zh="停顿呼吸后放慢说一遍即可。",
                        )
                    )
                    break
        return cards[:4]

    def _summary(self, stats: Stats) -> list[str]:
        lines = [
            f"时长 {stats.duration_s:.0f} 秒，共 {stats.word_count} 词，净语速 {stats.net_wpm:.0f} 词/分钟。"
        ]
        if stats.filler_count or stats.weak_filler_count:
            lines.append(
                f"检出纯填充词 {stats.filler_count} 次、弱化词（like/actually 等）{stats.weak_filler_count} 次。"
            )
        else:
            lines.append("没有检出明显填充词，继续保持。")
        if stats.pause_count:
            lines.append(f"停顿 {stats.pause_count} 次、累计 {stats.pause_total_s:.1f} 秒。")
        if stats.repeat_count:
            lines.append(f"检测到 {stats.repeat_count} 处同词连用。")
        return lines

    def _followups(self, question: str, scenario: str = "interview") -> list[str]:
        if scenario == "speech":
            return list(_SPEECH_FOLLOWUPS)
        return list(_INTRO_FOLLOWUPS if _INTRO_HINT.search(question or "") else _GENERIC_FOLLOWUPS)


class LLMError(Exception):
    pass


_SYSTEM_PROMPT_BASE = """你是一位面向中文母语者的英文表达教练。你会收到一段演讲/回答的逐句转写与统计数据。
请分析并只输出一个 JSON 对象，结构如下：
{
  "summary_zh": ["…中文总结要点，2-3 条…"],
  "strengths": [{"quote_en": "逐字引用的原句", "quote_time": 该句开始秒数, "why_zh": "中文说明为什么好"}],
  "growth_areas": [{"quote_en": "逐字引用的原句", "quote_time": 秒, "why_zh": "中文说明问题",
                    "fix_en": "更地道的英文表达", "fix_zh": "中文解释这个改法"}],
  "follow_ups": ["3 个英文问题"]
}
硬性要求：
1. quote_en 必须逐字来自给出的转写原文，禁止编造；
2. why_zh / fix_zh / summary_zh 用简体中文，why_zh 每条不超过 25 字，直说问题，不铺垫；
3. 优先指出影响最大的问题，最多 4 条 growth_areas；
4. 只输出 JSON，不要多余文字。
"""

_RUBRICS = {
    "interview": "\n本场景是【求职面试】：回答应紧扣问题、简洁有结构（如 STAR）。句式重复与弱化词（like/you know）是明确的减分项。gaze 数据里 note_ratio 高=面试中低头看稿，同样减分。\n",
    "speech": "\n本场景是【公众演讲】：按 开场钩子(hook) → 主体 → 收尾(call-to-action) 评估结构。注意：句首重复可能是排比修辞(anaphora)、关键论点后的停顿是修辞技巧——这些默认是加分项，只有明显失控才提醒。重点批评：语气单调(monotone)、开场无力、结尾没有行动号召。gaze 数据里 note_ratio 高=依赖稿件，coverage 低=缺少与听众的视线交流，fixed_ratio 高=死盯一处。follow_ups 给观众可能提的问题。\n",
}


def _system_prompt(scenario: str) -> str:
    return _SYSTEM_PROMPT_BASE + _RUBRICS.get(scenario, _RUBRICS["interview"])


class LLMCoach:
    """OpenAI 兼容 chat completions 客户端。任何失败抛 LLMError，由上层兜底。"""

    slow = True  # 生成耗时，由调用方决定是否转后台异步
    def __init__(self, api_key: str | None = None, base_url: str | None = None,
                 model: str | None = None, transport: httpx.BaseTransport | None = None,
                 timeout: float = 60.0):
        self.api_key = api_key or os.environ.get("OPENAI_API_KEY", "")
        base = base_url or os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1")
        self.base_url = base.rstrip("/")
        self.model = model or os.environ.get("ELO_LLM_MODEL", "gpt-4o-mini")
        self._client = httpx.Client(
            base_url=self.base_url,
            transport=transport,
            timeout=timeout,
            headers={"Authorization": f"Bearer {self.api_key}"},
        )

    def coach(self, question: str, sentences: list[Sentence], stats: Stats | None,
              moments: list[Moment] | None = None, scenario: str = "interview",
              gaze: GazeOut | None = None) -> CoachReport:
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": _system_prompt(scenario)},
                {"role": "user", "content": _user_prompt(question, sentences, stats, scenario, gaze)},
            ],
        }
        try:
            resp = self._client.post("/chat/completions", json=payload)
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"]
            data = _extract_json(content)
            return _to_report(data)
        except (httpx.HTTPError, KeyError, IndexError, ValueError, TypeError) as exc:
            raise LLMError(str(exc)) from exc


def _user_prompt(question: str, sentences: list[Sentence], stats: Stats | None,
                 scenario: str = "interview", gaze: GazeOut | None = None) -> str:
    body = {
        "scenario": scenario,
        "gaze": gaze.model_dump() if gaze else None,
        "question": question,
        "stats": stats.model_dump() if stats else None,
        "sentences": [
            {"index": s.index, "start": round(s.start, 2), "text": s.text} for s in sentences
        ],
    }
    return json.dumps(body, ensure_ascii=False)


def _extract_json(content: str) -> dict:
    text = content.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\n?", "", text)
        text = re.sub(r"\n?```\s*$", "", text)
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no json object in response")
    return json.loads(text[start : end + 1])


def _to_report(data: dict) -> CoachReport:
    strengths = [
        StrengthCard(
            quote_en=c.get("quote_en"),
            quote_time=c.get("quote_time"),
            why_zh=str(c.get("why_zh", "")),
        )
        for c in data.get("strengths", [])
    ]
    growth = [
        GrowthCard(
            quote_en=str(c.get("quote_en", "")),
            quote_time=c.get("quote_time"),
            why_zh=str(c.get("why_zh", "")),
            fix_en=c.get("fix_en"),
            fix_zh=c.get("fix_zh"),
        )
        for c in data.get("growth_areas", [])
    ]
    return CoachReport(
        source="llm",
        summary_zh=[str(x) for x in data.get("summary_zh", [])],
        strengths=strengths,
        growth_areas=growth,
        follow_ups=[str(x) for x in data.get("follow_ups", [])],
    )


def build_coach() -> CoachClient:
    """有 OPENAI_API_KEY 用 LLM，否则启发式兜底。"""
    if os.environ.get("OPENAI_API_KEY"):
        return LLMCoach()
    return HeuristicCoach()
