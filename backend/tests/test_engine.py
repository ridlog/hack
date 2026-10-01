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
