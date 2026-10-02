from app.analysis.engine import analyze


def test_analyze_assigns_sentence_index(w):
    words = [w("I", 0, 0.2), w("um", 0.3, 0.6), w("think.", 0.7, 1.0), w("Great.", 1.3, 1.6)]
    res = analyze(words)
    assert [s.index for s in res.sentences] == [0, 1]
    fillers = [m for m in res.moments if m.type == "filler"]
    assert fillers[0].sentence_index == 0
    assert res.stats.filler_count == 1
    assert res.stats.word_count == 4


def test_moments_sorted_by_start(w):
    words = [w("Yeah.", 0, 0.2), w("Yeah.", 0.3, 0.5), w("um", 0.9, 1.1), w("hi.", 1.2, 1.4)]
    res = analyze(words)
    starts = [m.start for m in res.moments]
    assert starts == sorted(starts)
    assert {m.type for m in res.moments} == {"repeat", "filler"}


def test_top_crutch_in_stats(w):
    words = [
        w("I", 0, 0.2), w("like", 0.3, 0.5), w("it.", 0.6, 0.8),
        w("I", 0.9, 1.0), w("like", 1.1, 1.3), w("it.", 1.4, 1.6),
    ]
    res = analyze(words)
    assert res.stats.top_crutch.get("like") == 2


def test_moment_carries_word_indexes(w):
    words = [w("I", 0, 0.2), w("I", 0.3, 0.5), w("agree.", 0.6, 0.9)]
    res = analyze(words)
    repeat = [m for m in res.moments if m.type == "repeat"][0]
    assert repeat.word_indexes == [0, 1]


def test_stats_include_sentence_count_and_rate_series(w):
    words = [
        w("I", 0, 0.2), w("um", 0.3, 0.6), w("think.", 0.7, 1.0),
        w("Great.", 1.3, 1.6), w("Yes.", 1.7, 2.0),
    ]
    res = analyze(words)
    assert res.stats.sentence_count == 3
    assert res.rate_series  # 有语速采样点
    assert all("t" in p and "wpm" in p for p in res.rate_series)


def test_speech_mode_skips_opener_and_crutch(w):
    """演讲模式：句首重复可能是排比修辞，弱化词依赖交由 LLM 判断，规则层不报。"""
    words = [w("And", 0, 0.2), w("I", 0.3, 0.4), w("study", 0.5, 0.8), w("AI.", 0.9, 1.1),
             w("And", 1.2, 1.4), w("I", 1.5, 1.6), w("like", 1.7, 1.9), w("it.", 2.0, 2.2),
             w("And", 2.3, 2.5), w("I", 2.6, 2.7), w("work.", 2.8, 3.0)]
    speech = analyze(words, scenario="speech")
    interview = analyze(words, scenario="interview")
    assert speech.stats.top_openers == {}
    assert not [m for m in speech.moments if m.type in ("opener", "crutch")]
    assert [m for m in interview.moments if m.type == "opener"]


def test_speech_mode_relaxes_boundary_pauses(w):
    """演讲模式：句末修辞性停顿是技巧，仅超长（≥2.5s）或句中卡壳才报。"""
    words = [w("First,", 0, 0.3), w("point.", 0.4, 0.8), w("Next", 2.2, 2.5), w("point.", 2.6, 3.0),
             w("and", 3.3, 3.5), w("then", 3.6, 3.8), w("suddenly,", 3.9, 4.2), w("boom.", 4.3, 4.6)]
    speech = analyze(words, scenario="speech")
    interview = analyze(words, scenario="interview")
    # 句末 1.4s 停顿：面试报，演讲不报；句中 0.3s 两者都不报
    assert interview.stats.pause_count == 1
    assert speech.stats.pause_count == 0


def test_speech_mode_keeps_long_boundary_pauses(w):
    words = [w("First,", 0, 0.3), w("point.", 0.4, 0.8), w("Next", 4.5, 4.8), w("point.", 4.9, 5.3)]
    speech = analyze(words, scenario="speech")
    assert speech.stats.pause_count == 1  # 3.7s 句末停顿仍然值得提醒


def test_pause_moments_carry_boundary_flag(w):
    words = [w("Hi.", 0, 0.3), w("There", 1.5, 1.8), w("friend,", 1.9, 2.1), w("yes.", 3.5, 3.8)]
    pauses = [m for m in analyze(words).moments if m.type == "pause"]
    assert len(pauses) == 2
    assert pauses[0].at_boundary is True   # Hi. 之后的停顿
    assert pauses[1].at_boundary is False  # friend, 句中停顿
