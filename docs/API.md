# API 文档

Base URL：`http://127.0.0.1:8000` · 交互式文档：`/api/docs`（FastAPI 自动生成）

## 输出语言（2026-10-17）

新生成的规则与 LLM 点评、时间轴说明、服务错误均使用英文。系统提示词和请求内容明确声明英文输出；生成字段含中文时拒绝该模型结果并保留英文规则反馈，原句引用不受该校验影响。为保持接口兼容，字段 `summary_zh`、`why_zh`、`fix_zh` 名称暂时保留，但新数据值为英文；`quote_en` 保留原始引用。已存历史报告保持原语言，不在读取时翻译。

## 会话

### `POST /api/sessions` — 上传音频，转写 + 分析 + 教练报告

| 参数 | 位置 | 类型 | 说明 |
|---|---|---|---|
| `audio` | form-data file | WAV（必填） | 前端已统一编码为 16-bit PCM WAV；其他格式需自行解码 |
| `question` | form-data text | string | 演讲/问题提示，默认 `Please introduce yourself briefly.`；进入 LLM 提示词与问题预演生成 |

```bash
curl -X POST http://127.0.0.1:8000/api/sessions \
  -F "audio=@/tmp/elo_demo.wav;type=audio/wav" \
  -F "question=Please introduce yourself briefly."
```

**200 响应**（`SessionOut`，节选）：

```json
{
  "id": "7f9d1750cb04",
  "created_at": "2026-10-01T20:38:12+00:00",
  "question": "Please introduce yourself briefly.",
  "duration_s": 16.7,
  "audio_url": "/api/sessions/7f9d1750cb04/audio",
  "sentences": [
    {
      "index": 0, "start": 0.0, "end": 4.9,
      "text": "Um, Hi, I am a graduate student at Um, the Chinese University of Hong Kong,",
      "words": [{ "text": "Um,", "start": 0.0, "end": 0.4 }]
    }
  ],
  "moments": [
    { "type": "filler", "start": 0.0, "end": 0.4, "duration": null,
      "detail": "Um,", "sentence_index": 0, "word_indexes": [0, 0] },
    { "type": "pause", "start": 4.9, "end": 6.3, "duration": 1.4,
      "detail": "Pause 1.4s", "sentence_index": 0, "word_indexes": null }
  ],
  "stats": {
    "duration_s": 16.7, "word_count": 42, "sentence_count": 5,
    "net_wpm": 148.85, "gross_wpm": 148.85,
    "filler_count": 3, "weak_filler_count": 2,
    "pause_count": 0, "pause_total_s": 0.0,
    "repeat_count": 0, "top_crutch": { "like": 1 }, "top_openers": { "and": 3 }
  },
  "rate_series": [{ "t": 0.0, "wpm": 157.5 }, { "t": 2.0, "wpm": 150.0 }],
  "coach_pending": false,
  "coach": {
    "source": "heuristic",
    "summary_zh": ["Duration 17 seconds, 42 words, net speaking rate 149 words per minute."],
    "strengths": [{ "quote_en": "…", "quote_time": 0.0, "why_zh": "…" }],
    "growth_areas": [{ "quote_en": "yeah.", "quote_time": 16.9,
                       "why_zh": "The ending feels rushed…",
                       "fix_en": "That's a quick snapshot of who I am — happy to dive deeper into any part.",
                       "fix_zh": "Finish with a clear closing sentence." }],
    "follow_ups": ["What drew you to this field in the first place?", "…", "…"]
  },
  "asr_model": "base.en"
}
```

### `GET /api/sessions` — 列出全部会话
返回 `[{ "id", "created_at", "question", "duration_s" }]`，按创建时间倒序。

### `GET /api/sessions/{id}` — 会话详情
返回完整 `SessionOut`。404 = 会话不存在。

**两阶段点评**：配置了 `OPENAI_API_KEY` 时，`POST /api/sessions` 在转写+规则分析完成
后立即返回（`coach_pending: true`，`coach` 为规则引擎结果）；GLM 深度点评后台生成
（约 10–30 秒），完成后同一会话的 `coach` 被替换且 `coach_pending: false`。前端轮询
`GET /api/sessions/{id}` 即可。LLM 失败时保留规则点评并不报错。

### `GET /api/sessions/{id}/audio` — 会话原始录音
返回 `audio/wav`。404 = 音频不存在。

### `GET /api/health`
返回 `{ "ok": true, "asr": "base.en" }`（`asr: "fake"` 表示离线演示模式）。

## 错误处理约定

- 上传缺 `audio` 字段 → `422`
- LLM 调用失败**不报错**：自动回落 `HeuristicCoach`，`coach.source` 字段可区分来源
- 转写音频太短：前端拦截（<2KB 提示重录），后端照常分析（可能得到空转写 → 空句子/空事件）

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `ELO_ASR_PROVIDER` | `local` | `local`（本地 whisper）或 `assemblyai`（云端 Universal，保留填充词） |
| `ASSEMBLYAI_API_KEY` | （空） | provider=assemblyai 时必填，新账户有免费额度 |
| `ELO_AAI_LANGUAGE` | `en` | AssemblyAI 语言码 |
| `ELO_AAI_MODEL` | `universal-3-5-pro` | 预录制模型（$0.21/小时，18 语种）；中文/粤语切 `universal-2`（$0.15/小时，99 语种）。流式另有 Universal-3.6 Pro Realtime（$0.45/小时），P1 实时模式再评估 |
| `OPENAI_API_KEY` | （空=规则引擎） | 启用 LLM 教练 |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | 任意 OpenAI 兼容网关 |
| `ELO_LLM_MODEL` | `gpt-4o-mini` | 模型名 |
| `ELO_ASR_MODEL` | `base.en` | 本地 whisper 模型（`small.en`/`large-v3-turbo`…） |
| `ELO_FAKE_ASR` | （关闭） | `=1` 时优先级最高，返回固定转写（离线演示/CI） |
| `ELO_DATA_DIR` | `backend/data` | 会话存储目录 |

> 填充词检出对比：`ASSEMBLYAI_API_KEY=xxx .venv/bin/python scripts/compare_fillers.py /tmp/elo_demo.wav`
