"""本地 whisper vs AssemblyAI 的填充词检出对比。

用法:
  .venv/bin/python scripts/compare_fillers.py /tmp/elo_demo.wav            # 仅本地
  ASSEMBLYAI_API_KEY=xxx .venv/bin/python scripts/compare_fillers.py ...   # 双方对比

对同一段音频分别跑两个 provider，输出：转写全文、填充词/弱化词计数、各自抓到的词形。
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from app.analysis.engine import analyze  # noqa: E402
from app.asr import FasterWhisperASR  # noqa: E402
from app.config import load_env  # noqa: E402

load_env()


def report(name: str, words) -> None:
    result = analyze(words)
    s = result.stats
    print(f"\n===== {name} =====")
    print(f"[转写] {' '.join(w.text for w in words)}")
    print(
        f"[统计] words={s.word_count} filler={s.filler_count} weak={s.weak_filler_count} "
        f"pause={s.pause_count}({s.pause_total_s}s) repeat={s.repeat_count} net_wpm={s.net_wpm}"
    )
    print(f"[填充词] {sorted(s.top_crutch) or '-'}")
    for m in result.moments:
        if m.type in ("filler", "elongation"):
            print(f"  · {m.start:>6.2f}s  {m.detail}")


def main() -> None:
    path = sys.argv[1]
    local = FasterWhisperASR()
    report(f"本地 {local.model_name}", local.transcribe(path))

    if not os.environ.get("ASSEMBLYAI_API_KEY"):
        print("\n(未设置 ASSEMBLYAI_API_KEY，跳过云端对比)")
        return
    from app.asr_assemblyai import AssemblyAIASR

    cloud = AssemblyAIASR()
    report(f"云端 {cloud.model_name} language={cloud.language}", cloud.transcribe(path))


if __name__ == "__main__":
    main()
