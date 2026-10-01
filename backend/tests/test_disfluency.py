from app.analysis.disfluency import detect_fillers, detect_pauses


def test_pure_filler_um(w):
    words = [w("I", 0, 0.3), w("um", 0.4, 0.8), w("think", 0.9, 1.4), w("so.", 1.5, 1.8)]
    moments = detect_fillers(words)
    assert len(moments) == 1
    assert moments[0].type == "filler"
    assert moments[0].detail == "um"
    assert abs(moments[0].start - 0.4) < 1e-6


def test_elongation(w):
    words = [w("emmmm", 0, 1.0), w("okay.", 1.1, 1.5)]
    moments = detect_fillers(words)
    assert len(moments) == 1
    assert moments[0].type == "elongation"


def test_weak_filler_single(w):
    words = [w("I", 0, 0.2), w("like", 0.3, 0.6), w("love", 0.7, 1.0), w("it.", 1.1, 1.3)]
    moments = detect_fillers(words)
    assert [m.type for m in moments] == ["weak"]
    assert moments[0].detail == "like"


def test_weak_filler_bigram(w):
    words = [w("You", 0, 0.2), w("know,", 0.3, 0.5), w("whatever.", 0.6, 1.0)]
    moments = detect_fillers(words)
    assert len(moments) == 1
    assert moments[0].type == "weak"
    assert moments[0].detail == "you know"


def test_case_insensitive_and_punctuation_stripped(w):
    words = [w("UM,", 0, 0.4), w("hi.", 0.5, 0.8)]
    moments = detect_fillers(words)
    assert len(moments) == 1
    assert moments[0].type == "filler"


def test_chinese_filler(w):
    words = [w("嗯", 0, 0.4), w("你好。", 0.5, 0.9)]
    moments = detect_fillers(words)
    assert len(moments) == 1
    assert moments[0].type == "filler"


def test_no_false_positive(w):
    words = [w("I", 0, 0.2), w("worked", 0.3, 0.8), w("hard.", 0.9, 1.2)]
    assert detect_fillers(words) == []


def test_pauses(w):
    words = [w("Hello", 0, 0.5), w("there.", 0.6, 1.0), w("Anyway", 3.2, 3.6)]
    moments = detect_pauses(words, min_pause=1.2)
    assert len(moments) == 1
    assert moments[0].type == "pause"
    assert abs(moments[0].duration - 2.2) < 1e-6


def test_no_pause_below_threshold(w):
    words = [w("Hello", 0, 0.5), w("there.", 0.6, 1.0)]
    assert detect_pauses(words, min_pause=1.2) == []
