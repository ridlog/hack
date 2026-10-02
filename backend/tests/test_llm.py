import json

import httpx
import pytest

from app.llm import LLMCoach, LLMError


VALID = json.dumps(
    {
        "summary_zh": ["整体完整。"],
        "strengths": [{"quote_en": "I study AI.", "why_zh": "信息明确。"}],
        "growth_areas": [
            {
                "quote_en": "Yeah.",
                "why_zh": "结尾仓促。",
                "fix_en": "Thanks — happy to take questions.",
                "fix_zh": "用收束句结尾。",
            }
        ],
        "follow_ups": ["q1", "q2", "q3"],
    }
)


def make_client(handler):
    return LLMCoach(
        api_key="k", base_url="https://fake", model="m", transport=httpx.MockTransport(handler)
    )


def _resp(content):
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


def test_llm_coach_parses_json():
    rep = make_client(lambda req: _resp(VALID)).coach(
        question="q", sentences=[], stats=None, moments=[]
    )
    assert rep.source == "llm"
    assert rep.growth_areas[0].fix_en.startswith("Thanks")
    assert rep.summary_zh == ["整体完整。"]


def test_llm_coach_strips_code_fence():
    rep = make_client(lambda req: _resp("```json\n" + VALID + "\n```")).coach(
        question="q", sentences=[], stats=None, moments=[]
    )
    assert rep.source == "llm"


def test_llm_error_on_bad_json():
    with pytest.raises(LLMError):
        make_client(lambda req: _resp("完全不是 JSON")).coach(
            question="q", sentences=[], stats=None, moments=[]
        )


def test_llm_error_on_http_error():
    with pytest.raises(LLMError):
        make_client(lambda req: httpx.Response(500)).coach(
            question="q", sentences=[], stats=None, moments=[]
        )


def test_llm_prompt_carries_scenario():
    captured = {}

    def handler(req: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(req.read().decode())
        return _resp(VALID)

    make_client(handler).coach(question="q", sentences=[], stats=None, moments=[], scenario="speech")
    user_content = captured["body"]["messages"][1]["content"]
    assert '"scenario": "speech"' in user_content
    assert "hook" in captured["body"]["messages"][0]["content"].lower()
