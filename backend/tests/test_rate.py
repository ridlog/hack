from app.schemas import Moment

from app.analysis.rate import compute_rate


def test_compute_rate(w):
    words = [w(f"word{i}", i * 1.0, i * 1.0 + 0.5) for i in range(10)]
    pause = Moment(type="pause", start=9.5, end=14.5, duration=5.0, detail="停顿 5.0s")
    r = compute_rate(words, [pause])
    assert r["word_count"] == 10
    assert abs(r["duration_s"] - 9.5) < 1e-6
    assert abs(r["net_wpm"] - 10 / (4.5 / 60)) < 0.01
    assert abs(r["gross_wpm"] - 10 / (9.5 / 60)) < 0.01


def test_empty(w):
    r = compute_rate([], [])
    assert r["net_wpm"] == 0
    assert r["duration_s"] == 0
    assert r["word_count"] == 0
