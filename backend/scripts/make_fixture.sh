#!/bin/zsh
# 用 macOS 自带 TTS 生成一段含填充词的模拟面试回答（真实 ASR 冒烟测试素材）
set -e
OUT_AIFF="${1:-/tmp/elo_demo.aiff}"
OUT_WAV="${2:-/tmp/elo_demo.wav}"
TEXT="Um, hi. I am a graduate student at, um, the Chinese University of Hong Kong. And I study artificial intelligence. And I like, you know, machine learning. And I work on, emmm, multi agent systems. I am searching for internship opportunities. Yeah."
say -v Samantha -o "$OUT_AIFF" "$TEXT"
afconvert -f WAVE -d LEI16@16000 -c 1 "$OUT_AIFF" "$OUT_WAV"
echo "fixture ready: $OUT_WAV"
