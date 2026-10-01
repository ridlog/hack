from app.schemas import Moment, Word

from app.analysis.rate import compute_rate, compute_rate_series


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


def test_rate_series_windows(w):
    # 10 个词，起点 0..9 秒：窗口 6s、步长 3s → t=0 和 t=3 两个采样点
    words = [w(f"word{i}", float(i), float(i) + 0.5) for i in range(10)]
    points = compute_rate_series(words, window_s=6.0, step_s=3.0)
    assert [(p["t"], p["wpm"]) for p in points] == [(0.0, 60.0), (3.0, 60.0)]


def test_rate_series_short_audio_single_point(w):
    # 音频短于窗口时，返回覆盖全部时长的单点
    words = [w("hi", 0.0, 0.5), w("there.", 0.6, 1.0)]
    points = compute_rate_series(words, window_s=10.0, step_s=2.0)
    assert len(points) == 1
    assert points[0]["t"] == 0.0
    assert abs(points[0]["wpm"] - 2 / (1.0 / 60)) < 0.01


def test_rate_series_empty(w):
    assert compute_rate_series([], window_s=8, step_s=2) == []
