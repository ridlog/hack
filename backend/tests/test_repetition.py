from app.schemas import Sentence

from app.analysis.repetition import (
    detect_crutch_words,
    detect_immediate_repeats,
    detect_opener_patterns,
)


def S(text, start, end, idx):
    return Sentence(index=idx, start=start, end=end, text=text, words=[])


def test_immediate_repeat(w):
    words = [w("I", 0, 0.2), w("I", 0.3, 0.4), w("think", 0.5, 0.9), w("so.", 1.0, 1.2)]
    moments = detect_immediate_repeats(words)
    assert len(moments) == 1
    assert moments[0].type == "repeat"
    assert "2" in moments[0].detail
    assert moments[0].start == 0.0


def test_run_of_yeah(w):
    words = [w("Yeah.", 0, 0.3), w("Yeah.", 0.4, 0.6), w("Yeah.", 0.7, 0.9), w("Yeah.", 1.0, 1.2)]
    moments = detect_immediate_repeats(words)
    assert len(moments) == 1
    assert "4" in moments[0].detail


def test_repeat_ignores_fillers(w):
    words = [w("um", 0, 0.3), w("um", 0.4, 0.6)]
    assert detect_immediate_repeats(words) == []


def test_no_repeat_different_words(w):
    words = [w("I", 0, 0.2), w("you", 0.3, 0.5)]
    assert detect_immediate_repeats(words) == []


def test_opener_pattern():
    sents = [
        S("And I studied AI.", 0, 2, 0),
        S("And I like ML.", 2.5, 4, 1),
        S("And I work hard.", 4.5, 6, 2),
        S("Finally, done.", 6.5, 8, 3),
    ]
    moments = detect_opener_patterns(sents, min_count=3)
    assert len(moments) == 1
    assert moments[0].type == "opener"
    assert "And" in moments[0].detail
    assert "3" in moments[0].detail


def test_opener_ignores_pronouns():
    sents = [S("I think so.", 0, 1, 0), S("I believe so.", 1.5, 2.5, 1), S("I agree.", 3, 4, 2)]
    assert detect_opener_patterns(sents, min_count=3) == []


def test_crutch_words(w):
    words = [w("like", 0, 0.3)]
    for i in range(6):
        words.append(w(f"word{i}", 0.4 + i * 0.2, 0.5 + i * 0.2))
    words += [w("like", 2.0, 2.3), w("x", 2.4, 2.5), w("like", 2.6, 2.9), w("y", 3.0, 3.1), w("like", 3.2, 3.5)]
    moments = detect_crutch_words(words, min_count=4)
    assert len(moments) == 1
    assert moments[0].type == "crutch"
    assert "like" in moments[0].detail
    assert "4" in moments[0].detail
