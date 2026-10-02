"""真实 ASR 冒烟测试：对音频文件跑 完整分析管线 并打印结果。

用法: .venv/bin/python scripts/smoke_real_asr.py /tmp/elo_demo.wav
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from app.analysis.engine import analyze  # noqa: E402
from app.asr import FasterWhisperASR  # noqa: E402
from app.config import load_env  # noqa: E402
from app.llm import HeuristicCoach  # noqa: E402

load_env()


def main() -> None:
    path = sys.argv[1]
    asr = FasterWhisperASR()
    print(f"[asr] model={asr.model_name}")
    words = asr.transcribe(path)
    print(f"[transcript] {' '.join(w.text for w in words)}")

    result = analyze(words)
    s = result.stats
    print(
        f"[stats] words={s.word_count} net_wpm={s.net_wpm} filler={s.filler_count} "
        f"weak={s.weak_filler_count} pauses={s.pause_count}({s.pause_total_s}s) repeats={s.repeat_count}"
    )
    for m in result.moments:
        print(f"[moment] {m.type:<10} {m.start:>6.2f}s  {m.detail}")

    coach = HeuristicCoach().coach(
        "Please introduce yourself briefly.", result.sentences, result.stats, result.moments
    )
    print(f"[coach] strengths={len(coach.strengths)} growth={len(coach.growth_areas)}")
    for c in coach.growth_areas:
        print(f"  - 引用: {c.quote_en!r}")
        print(f"    问题: {c.why_zh}")


if __name__ == "__main__":
    main()
