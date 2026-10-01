from app.analysis.sentences import build_sentences


def test_breaks_on_punctuation(w):
    words = [
        w("Hello", 0, 0.5),
        w("world.", 0.6, 1.0),
        w("Second", 1.2, 1.6),
        w("sentence.", 1.7, 2.2),
    ]
    s = build_sentences(words)
    assert len(s) == 2
    assert s[0].text == "Hello world."
    assert s[0].start == 0.0 and s[0].end == 1.0
    assert s[1].index == 1
    assert s[1].text == "Second sentence."
    assert s[1].start == 1.2 and s[1].end == 2.2


def test_breaks_on_long_gap(w):
    words = [w("Hello", 0, 0.5), w("there", 0.6, 1.0), w("Anyway", 4.0, 4.5)]
    s = build_sentences(words)
    assert len(s) == 2
    assert s[1].text == "Anyway"


def test_no_break_on_comma(w):
    words = [w("Hello,", 0, 0.5), w("world", 0.6, 1.0), w("again.", 1.1, 1.5)]
    s = build_sentences(words)
    assert len(s) == 1
    assert s[0].text == "Hello, world again."


def test_empty_returns_empty_list():
    assert build_sentences([]) == []


def test_sentence_carries_words(w):
    words = [w("Hi", 0, 0.3), w("there.", 0.4, 0.8)]
    s = build_sentences(words)
    assert s[0].words == words


def test_breaks_before_chained_conjunction(w):
    """连续语流中 whisper 常只给逗号；在已有一定长度的分句前遇到 and/so/but/yeah 时断句。"""
    words = [
        w("I", 0, 0.2), w("work", 0.3, 0.6), w("on", 0.7, 0.9), w("agents,", 1.0, 1.3),
        w("and", 1.4, 1.6), w("I", 1.7, 1.8), w("study", 1.9, 2.2), w("AI,", 2.3, 2.6),
        w("and", 2.7, 2.9), w("yeah.", 3.0, 3.3),
    ]
    s = build_sentences(words)
    assert len(s) == 3
    assert s[1].text.startswith("and")
    assert s[2].text.startswith("and")


def test_no_conjunction_break_in_short_clause(w):
    words = [w("I", 0, 0.2), w("like", 0.3, 0.6), w("it", 0.7, 0.9), w("and", 1.0, 1.2), w("this.", 1.3, 1.6)]
    s = build_sentences(words)
    assert len(s) == 1
