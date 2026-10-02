from app.analysis.engine import analyze
from app.llm import HeuristicCoach


def build_transcript(w):
    """约 24 词、无停顿的模拟回答：含 um、三句 And 开头、以 Yeah 收尾。"""
    words = []
    t = 0.0

    def add(*tokens, dur=0.35, gap=0.15):
        nonlocal t
        for tok in tokens:
            words.append(w(tok, t, t + dur))
            t += dur + gap

    add("Hey", "um,", "I", "am", "a", "graduate", "student.")
    t += 0.1
    add("And", "I", "study", "AI.")
    t += 0.1
    add("And", "I", "like", "machine", "learning.")
    t += 0.1
    add("And", "I", "work", "on", "agents.")
    t += 0.1
    add("Yeah.")
    return words


def test_heuristic_coach_evidence_based(w):
    res = analyze(build_transcript(w))
    coach = HeuristicCoach().coach(
        question="Please introduce yourself.",
        sentences=res.sentences,
        stats=res.stats,
        moments=res.moments,
    )
    assert coach.source == "heuristic"
    assert coach.growth_areas, "should produce growth cards from rule events"
    quotes = " ".join(c.quote_en for c in coach.growth_areas)
    assert "Yeah." in quotes  # 弱结尾被点名
    assert any(c.quote_en.startswith("And") for c in coach.growth_areas)  # 句式依赖
    assert coach.strengths  # 至少一张优势卡
    for c in coach.growth_areas:
        assert c.why_zh, "中文说明必须存在"
        # 引用必须是转写原句的逐字片段
        assert any(c.quote_en in s.text for s in res.sentences)


def test_heuristic_coach_followups_for_intro(w):
    res = analyze(build_transcript(w))
    coach = HeuristicCoach().coach(
        question="Please introduce yourself.",
        sentences=res.sentences,
        stats=res.stats,
        moments=res.moments,
    )
    assert len(coach.follow_ups) == 3
    assert all(q.strip() for q in coach.follow_ups)


def test_heuristic_coach_speech_followups_differ(w):
    res = analyze(build_transcript(w))
    interview = HeuristicCoach().coach(
        question="Please introduce yourself.", sentences=res.sentences, stats=res.stats, moments=res.moments
    )
    speech = HeuristicCoach().coach(
        question="Please introduce yourself.", sentences=res.sentences, stats=res.stats,
        moments=res.moments, scenario="speech",
    )
    assert speech.follow_ups != interview.follow_ups
    assert all(q.strip() for q in speech.follow_ups)


def test_heuristic_coach_summary_is_chinese(w):
    res = analyze(build_transcript(w))
    coach = HeuristicCoach().coach(
        question="Tell me about a project.",
        sentences=res.sentences,
        stats=res.stats,
        moments=res.moments,
    )
    assert coach.summary_zh
    assert all(any("\u4e00" <= ch <= "\u9fff" for ch in line) for line in coach.summary_zh)
