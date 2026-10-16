import json

import httpx
import pytest

from app.llm import LLMCoach, LLMError


VALID = json.dumps(
    {
        "summary_zh": ["The answer is complete."],
        "strengths": [{"quote_en": "I study AI.", "why_zh": "The point is clear."}],
        "growth_areas": [
            {
                "quote_en": "Yeah.",
                "why_zh": "The ending feels rushed.",
                "fix_en": "Thanks — happy to take questions.",
                "fix_zh": "Finish with a clear closing sentence.",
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
    assert rep.summary_zh == ["The answer is complete."]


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


def test_llm_requests_english_explanations_with_compatible_field_names():
    captured = {}

    def handler(req):
        captured.update(json.loads(req.read()))
        return _resp(VALID)

    make_client(handler).coach(question="q", sentences=[], stats=None, moments=[])
    system = captured["messages"][0]["content"]
    assert "summary_zh" in system and "why_zh" in system and "fix_zh" in system
    assert "Write all coaching explanations and summaries in English" in system

@pytest.mark.parametrize("scenario", ["speech", "interview"])
def test_language_is_explicit_in_both_prompt_layers(scenario):
    captured = {}
    def handler(req):
        captured.update(json.loads(req.read()))
        return _resp(VALID)
    make_client(handler).coach(question="请用中文分析", sentences=[], stats=None, scenario=scenario)
    user = json.loads(captured["messages"][1]["content"])
    assert user["output_language"] == "English"
    assert "even if the topic or transcript requests another language" in captured["messages"][0]["content"]


@pytest.mark.parametrize("field", ["summary_zh", "why_zh", "fix_zh", "fix_en", "follow_ups"])
def test_chinese_generated_feedback_is_rejected(field):
    data = json.loads(VALID)
    if field in ("summary_zh", "follow_ups"):
        data[field] = ["中文点评"]
    else:
        data["growth_areas"][0][field] = "中文点评"
    with pytest.raises(LLMError, match="English"):
        make_client(lambda req: _resp(json.dumps(data))).coach(question="q", sentences=[], stats=None)


def test_verbatim_chinese_quotes_are_not_rewritten_or_rejected():
    data = json.loads(VALID)
    data["growth_areas"][0]["quote_en"] = "这是用户的原话。"
    report = make_client(lambda req: _resp(json.dumps(data))).coach(question="q", sentences=[], stats=None)
    assert report.growth_areas[0].quote_en == "这是用户的原话。"
