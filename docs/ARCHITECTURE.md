# 架构文档

## 技术栈

| 层 | 选型 | 理由 |
|---|---|---|
| 前端 | React 18 + Vite + TS，无 UI 框架（手写 CSS） | 黑客松速度 + 视觉完全可控（与 Yoodli 区分） |
| 后端 | FastAPI + uvicorn（Python 3.14） | 异步上传、自动 OpenAPI 文档、生态适配 ASR |
| ASR | faster-whisper（CTranslate2 int8，本地 CPU） | 词级时间戳、免费、离线、隐私 |
| LLM | OpenAI 兼容 chat completions（可选） | 任何兼容网关可接；无 key 时规则引擎兜底 |
| 存储 | 本地文件（JSON + WAV） | P0 最简；P1 迁 SQLite |
| 测试 | pytest（47）/ vitest（14） | TDD 工作流 |

## 数据流

```
浏览器 MediaRecorder(webm/opus)
  → WebAudio decodeAudioData 解码、混音单声道 → PCM WAV（前端 encodeWav）
  → POST /api/sessions (multipart)
  → FasterWhisperASR.transcribe()          [词级时间戳, vad_filter=False]
  → build_sentences()                      [标点/间隔/连词意群 三种断句]
  → detect_fillers / detect_pauses / detect_immediate_repeats
    / detect_opener_patterns / detect_crutch_words
  → compute_rate / compute_rate_series
  → CoachClient.coach()                    [LLM 优先，失败回落 HeuristicCoach]
  → SessionOut(JSON) + WAV 落盘 backend/data/
  → 前端复盘页：时间轴 / 手风琴 / 教练卡片 / 逐句转写（全部事件可点击回放）
```

## 目录结构

```
backend/
  app/
    schemas.py            # 领域模型（pydantic）：Word/Sentence/Moment/Stats/CoachReport/SessionOut
    asr.py                # FasterWhisperASR + load_wav_16k（自研 WAV 读取/重采样）+ FakeASR
    llm.py                # HeuristicCoach（规则兜底）+ LLMCoach（OpenAI 兼容）+ build_coach()
    store.py              # SessionStore：JSON + WAV 落盘
    main.py               # create_app()：API 路由 + 前端静态托管
    analysis/
      sentences.py        # 断句：终止标点 / >2.5s 间隔 / 连词意群（满4词遇 and/so/but/yeah/…）
      disfluency.py       # 填充词（含拉长音压缩匹配）、弱化词（单词+bigram）、停顿
      repetition.py       # 同词连用、句式依赖（句首统计）、高频依赖词
      rate.py             # 净/毛语速 + 滑动窗口语速曲线 compute_rate_series
      engine.py           # analyze() 编排 + 事件归属句子 + 汇总统计
  tests/                  # pytest，47 个测试
  scripts/
    make_fixture.sh       # macOS say+afconvert 生成冒烟音频
    smoke_real_asr.py     # 真实 ASR 全管线冒烟
frontend/
  src/lib/                # 纯逻辑（全有单测）：wav/audio 编码、highlight、timeline、analysis 分组
  src/components/         # RecordView / ReviewView / StatsStrip / TimelineRibbon /
                          # CoachReport / TranscriptList / AnalysisPanel / RateGauge / RateChart
  tests/                  # vitest，14 个测试
```

## 数据模型（核心）

```jsonc
// Moment：一切可回放事件的统一形态（时间轴刻度 = Moment）
{
  "type": "filler|elongation|weak|pause|repeat|opener|crutch",
  "start": 0.5, "end": 0.8, "duration": null,
  "detail": "um",                 // 展示文本（如 "\"I\" ×2" / "停顿 2.3s" / "连续 3 句以 \"And\" 开头"）
  "sentence_index": 0,            // 归属句子（转写高亮/引用定位用）
  "word_indexes": [0, 0]          // 全局词下标区间（前端高亮 token 用）
}

// SessionOut 关键字段
{
  "id": "cc74c4bbfc65", "question": "...", "audio_url": "/api/sessions/{id}/audio",
  "sentences": [{ "index": 0, "start": 0.0, "end": 4.0, "text": "...", "words": [ {"text","start","end"} ] }],
  "moments": [Moment],
  "stats": { "duration_s","word_count","sentence_count","net_wpm","gross_wpm",
             "filler_count","weak_filler_count","pause_count","pause_total_s",
             "repeat_count","top_crutch":{},"top_openers":{} },
  "rate_series": [{ "t": 0.0, "wpm": 157.5 }],
  "coach": { "source": "llm|heuristic",
             "summary_zh": [], "strengths": [{ "quote_en","quote_time","why_zh" }],
             "growth_areas": [{ "quote_en","quote_time","why_zh","fix_en","fix_zh" }],
             "follow_ups": [] }
}
```

## 关键设计决策（为什么这样做）

1. **VAD 关闭（`vad_filter=False`）**：whisper 自带 VAD 会剪掉静音，词间隙就不真实了；
   停顿检测依赖真实时间轴上"上一个词结束 → 下一个词开始"的 gap。
2. **不走 PyAV**：新版 av 移除了 faster-whisper 依赖的 `metadata_errors` 参数（Python 3.14
   只有新 av 的 wheel）。产品链路里前端总是上传 WAV（浏览器 decodeAudioData 已解码任何
   格式），所以后端用标准库 `wave` + numpy 线性重采样即可，`load_wav_16k()` 见 asr.py。
3. **连词意群断句**：口语里 whisper 常整段只给逗号。规则：当前分句满 4 词且下一个词是
   and/so/but/because/yeah/well/okay（剥标点后）即断句。这使句式依赖检测在真实语流上可用。
4. **规则与 LLM 分层**：填充词/停顿/重复是确定性规则——便宜、稳定、可单测、可实时；
   LLM 只做逻辑层（结构、含糊、结尾），并强制"引用原文"约束。LLM 失败自动回落启发式教练，
   产品永不 500。
5. **教练输出即 JSON 契约**（strengths/growth_areas/follow_ups），P1 的重录对比、趋势图
   都是加字段，不动结构。
6. **事件归属句子**：`_assign_sentence_index` 先看事件起点落在哪个句子跨度内，否则归下一个
   句子（停顿通常发生在"下一句开口之前"的语义边界）。

## 并发模型（2026-10 重构后）

- **单 Pod + FastAPI 同步端点跑线程池**（anyio 默认 40 线程）：`create_session` 为 `def`
  而非 `async def`——AssemblyAI 上传/轮询（最长 120s）与韵律 CPU 计算都在线程池线程里
  发生，**不会冻结事件循环**，多用户互不阻塞。这是踩过坑的教训：曾用 async 端点跑同步
  httpx + time.sleep，一个用户的转写会冻结整站。
- **GLM 后台线程有并发上限**（信号量 3），第 4 个起排队，防止线程爆炸与 OpenRouter 限流。
- **会话存储按 uuid 隔离 + 原子写**（tmp+os.replace），跨用户无共享可变状态；同会话的
  初始保存严格先于后台线程更新（竞态已修，见 git 历史）。
- **登录限速**：同 IP 10 分钟 5 次失败后 429（内存态，重启清零——单 Pod 足够）。
- **磁盘保留**：每次创建后清理，只保留最近 `ELO_MAX_SESSIONS`(300) 条且不超
  `ELO_RETENTION_DAYS`(14) 天。
- **扩展路径**：单节点 k3s 加副本即可横向扩（hostPath 共享文件，同一会话读写仍原子）；
  多节点需先换共享存储（NFS/S3）+ SQLite/Postgres。uvicorn 保持单 worker（多 worker 会让
  后台线程与限速状态翻倍，线程池已够用）。

## 已知限制

- whisper 会吞掉一部分纯填充词（业界已知问题）；拉长音与停顿检测部分兜底，
  彻底解法是 P1 的声学层（silero-vad + 延长音检测）
- `base.en` 模型对重口音的词错率偏高，可用 `ELO_ASR_MODEL=small.en` 提升
- 单机文件存储，无用户体系——P1 引 SQLite + 匿名设备 ID
- 语速曲线是滑动窗口词计数，未扣除窗口内停顿（与净语速口径略有差异，误差可接受）
