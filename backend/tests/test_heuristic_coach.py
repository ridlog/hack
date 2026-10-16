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
        assert c.why_zh, "An explanation must be present"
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


def test_heuristic_coach_explanations_are_english(w):
    res = analyze(build_transcript(w))
    coach = HeuristicCoach().coach(
        question="Tell me about a project.",
        sentences=res.sentences,
        stats=res.stats,
        moments=res.moments,
    )
    assert coach.summary_zh
    explanations = coach.summary_zh + [c.why_zh for c in coach.strengths + coach.growth_areas]
    explanations += [c.fix_zh for c in coach.growth_areas if c.fix_zh]
    assert all(not any("\u4e00" <= ch <= "\u9fff" for ch in line) for line in explanations)
    assert all(not any("\u4e00" <= ch <= "\u9fff" for ch in m.detail) for m in res.moments)


def test_english_feedback_covers_pause_repetition_and_crutch_words(w):
    words = [
        w("Actually", 0, 0.3), w("actually", 0.4, 0.7),
        w("actually", 0.8, 1.1), w("actually", 1.2, 1.5),
        w("I", 4.5, 4.8), w("built", 4.9, 5.2), w("it.", 5.3, 5.6),
    ]
    res = analyze(words)
    assert {"pause", "repeat", "crutch"} <= {m.type for m in res.moments}
    report = HeuristicCoach().coach("Tell me about your work.", res.sentences, res.stats, res.moments)
    assert len(report.growth_areas) == 3
    explanations = report.summary_zh + [c.why_zh for c in report.growth_areas]
    explanations += [c.fix_zh for c in report.growth_areas if c.fix_zh]
    explanations += [m.detail for m in res.moments]
    assert all(not any("\u4e00" <= ch <= "\u9fff" for ch in line) for line in explanations)
