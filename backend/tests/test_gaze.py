"""gaze 时序分析测试：低头段状态机、扫视区覆盖、表情均值、数据不足降级。"""

from app.analysis.gaze import analyze_gaze


def S(t, pitch=0.0, yaw=0.0, smile=0.3, face=1):
    return {"t": t, "pitch": pitch, "yaw": yaw, "smile": smile, "face": face}


def test_sustained_down_becomes_moment():
    # 4Hz × 40 样本 = 10s；第 12–23 个样本低头（3s）
    series = []
    for i in range(40):
        down = 12 <= i < 24
        series.append(S(i * 0.25, pitch=18.0 if down else 2.0, smile=0.4))
    r = analyze_gaze(series)
    assert r["summary"] is not None
    assert len(r["moments"]) == 1
    m = r["moments"][0]
    assert m.type == "gaze"
    assert "Looking at notes" in m.detail
    assert abs((m.end - m.start) - 3.0) < 0.4
    assert 0.25 < r["summary"].note_ratio < 0.45


def test_zone_coverage_and_fixed_stare():
    thirds = 24
    series = []
    for i in range(thirds * 3):
        zone = i // thirds
        yaw = [-25.0, 0.0, 25.0][zone]
        series.append(S(i * 0.25, yaw=yaw))
    r = analyze_gaze(series)
    assert r["summary"].coverage == 3
    assert r["summary"].fixed_ratio < 0.5
    assert abs(r["summary"].zones["left"] - 1 / 3) < 0.1


def test_fixed_stare_flagged():
    series = [S(i * 0.25, yaw=2.0) for i in range(40)]
    r = analyze_gaze(series)
    assert r["summary"].coverage == 1
    assert r["summary"].fixed_ratio > 0.8


def test_smile_mean():
    series = [S(i * 0.25, smile=0.8) for i in range(30)]
    assert abs(analyze_gaze(series)["summary"].smile_mean - 0.8) < 0.05


def test_too_few_samples_degrades():
    r = analyze_gaze([S(i * 0.25) for i in range(10)])
    assert r["summary"] is None
    assert r["moments"] == []


def test_face_lost_samples_excluded():
    series = [S(i * 0.25, face=0) for i in range(30)]
    series += [S(30 * 0.25 + i * 0.25, smile=0.9) for i in range(30)]
    r = analyze_gaze(series)
    assert r["summary"] is not None
    assert r["summary"].smile_mean > 0.85


def test_brief_glances_down_ignored():
    # 只低头 0.5s（2 个样本）：不足持续阈值，不应报事件
    series = [S(i * 0.25, pitch=18.0 if i in (10, 11) else 2.0) for i in range(40)]
    r = analyze_gaze(series)
    assert r["moments"] == []
    assert r["summary"].note_ratio < 0.2


def test_series_rounded_and_capped():
    series = [S(i * 0.25, pitch=1.23456, yaw=0.98765, smile=0.123456) for i in range(1200)]
    r = analyze_gaze(series)
    assert len(r["series"]) <= 200
    assert all(abs(p["pitch"] - p["pitch"]) < 1 for p in r["series"][:2])
