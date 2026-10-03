# HANDOFF · 交接文档

> 给下一位接手的开发者（或未来的自己）。目标：30 分钟内跑起来，30 分钟内理解全貌。
> 最后更新：2026-10-01 · P0 完成 · 测试 47(pytest) + 14(vitest) 全绿

## 0. 现状快照

> 产品定位（2026-10 起）：**面向中文母语学生的英文演讲助手**——presentation/答辩/课堂演讲，
> 主打重铸自信与表现力训练；面试/答辩问答为副场景。文案与 rubric 均以演讲优先。

- **能跑**：演讲/问答双场景录音复盘（转写→卡壳检测→韵律/眼神分析→教练报告），已上线 https://elo.aicervending.com
- **在跑**：`http://127.0.0.1:8000`（后台 uvicorn；重启方法见下）
- **代码**：https://github.com/ridlog/hack （main 分支，每个功能一个 commit）
- **LLM**：未设 key，当前是规则引擎点评（`coach.source === "heuristic"`）

## 1. 从零跑起来

```bash
git clone git@github.com:ridlog/hack.git && cd hack

# 后端
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:create_app --factory --port 8000
#   注意 --factory：入口是 create_app()，不要用 app.main:app

# 前端（repo 里不含 dist，需要构建一次）
cd ../frontend && npm install && npm run build
# 构建后 FastAPI 自动托管 frontend/dist；开发热更模式用 `npm run dev`（5173，/api 代理 8000）
```

浏览器打开 http://127.0.0.1:8000 即可。首次调用真实 ASR 会从 HuggingFace 下载
`base.en` 模型（~75MB，缓存于 ~/.cache/huggingface）。

### 测试

```bash
cd backend  && .venv/bin/python -m pytest -q     # 47 passed
cd frontend && npm test                          # 14 passed
```

### 冒烟（不依赖浏览器/麦克风）

```bash
zsh backend/scripts/make_fixture.sh                       # say 生成含填充词的音频
cd backend && .venv/bin/python scripts/smoke_real_asr.py /tmp/elo_demo.wav
# 填充词检出对比（本地 vs 云端）：
ASSEMBLYAI_API_KEY=xxx .venv/bin/python scripts/compare_fillers.py /tmp/elo_demo.wav
# 或完全离线：ELO_FAKE_ASR=1 起服务，返回固定转写
```

## 2. 代码导览（每个文件一句话）

见 `docs/ARCHITECTURE.md` 的目录结构一节——那里就是导览。核心心智模型：

```
words(词级时间戳) ──> sentences(三种断句) ──> moments(一切可回放事件) ──> stats/rate_series
                                                                   └──> coach(引用原句的卡片)
```
前端复盘页的一切都由 SessionOut JSON 渲染：时间轴刻度=Moment，手风琴=按 type 聚合
Moment，教练卡片=coach 字段，逐句高亮=words+word_indexes。

## 3. 开发工作流（务必遵守）

1. **TDD**：先写测试看它红，再实现看它绿。后端测试是规格说明书，改行为先改测试
2. **每个功能测试全绿后 commit + push 一次**（用户要求的工作节奏）；commit message
   用 `feat(scope): 中文描述（TDD，N tests）` 风格
3. **前端纯逻辑放 `src/lib/`** 并配单测；组件只做渲染与状态
4. 后端新增字段 → `schemas.py` + `engine.py` + 测试 + 前端 `lib/api.ts` 类型 四处同步

## 4. 常见任务怎么做

### 接入 LLM（5 分钟）
```bash
export OPENAI_API_KEY=sk-...            # 或 OPENAI_BASE_URL 指向任意兼容网关
export ELO_LLM_MODEL=gpt-4o-mini        # 可选
```
提示词在 `backend/app/llm.py` 的 `_SYSTEM_PROMPT`（约束：quote_en 必须逐字引用原文、
中文结论英文改写、只输出 JSON）。LLM 挂了自动回落规则引擎，不会 500。

### 加一个新检测器（以"语调单一"为例）
1. `tests/` 写测试：构造带词级时间戳的输入，断言新 Moment(type=..., detail=...)
2. `app/analysis/` 新模块或并入现有模块，返回 `list[Moment]`
3. `engine.py analyze()` 接入（记得排进 moments 列表，归属句子自动处理）
4. 需要展示就加进 `frontend/src/components/AnalysisPanel.tsx` 的行模型 + `lib/api.ts` 类型

### 换 / 加 ASR provider（契约只有一个函数）

所有 provider 实现 `transcribe(path) -> list[Word]`（Word：text/start秒/end秒）。
内置三种：`FakeASR`（离线）、`FasterWhisperASR`（本地默认）、`AssemblyAIASR`
（云端，`disfluencies=keep` 保留 um/uh——本地 whisper 会吞填充词，云端补召回）。

接入新 provider 三步：
1. 仿 `app/asr_assemblyai.py` 写一个类（实现 transcribe + `model_name` 属性）
2. 在 `app/asr.py: get_asr()` 的 provider 路由里注册一个 `ELO_ASR_PROVIDER` 分支
3. `tests/` 用 `httpx.MockTransport` 写流程测试（参考 `test_asr_assemblyai.py`）

选型结论（2026-10 调研）：英文填充词召回首选 AssemblyAI Universal；本地免费升级
`ELO_ASR_MODEL=small.en|large-v3-turbo`；中文/粤语方向看 FunASR（Paraformer/SenseVoice，
词表自带语气字，阿里云有 `disfluency` 参数但要**显式关闭过滤**才保留"嗯/呃"）。
对比工具：`scripts/compare_fillers.py`。

### 换 ASR / 提升准确率（本地）
`ELO_ASR_MODEL=small.en`（更准更慢）；接口契约只有一条：`transcribe(path) -> list[Word]`。

### 部署建议
单机：`uvicorn` + Caddy/nginx 反代 + `ELO_DATA_DIR` 指到持久盘；前端 `npm run build`
后由 FastAPI 托管，无需独立静态服务。ASR 是 CPU int8，2C4G 可跑但并发≈1——
P1 多用户时改队列 + SQLite。完整部署路径（VPS/Cloudflare Tunnel/PaaS）与安全清单
见 `docs/DEPLOY.md`；内测门禁由 `ELO_BETA_USER`/`ELO_BETA_PASSWORD`/`ELO_SECRET`
三个环境变量控制（不设即无门禁，白名单见 `app/main.py: BetaGateMiddleware`）。

## 5. 已知坑（踩过的）

1. **PyAV × Python 3.14**：新 av 移除了 `metadata_errors`，faster-whisper 直接读文件会崩；
   已用 `asr.py: load_wav_16k()`（wave+numpy）绕开。**别把非 WAV 直接丢给 transcribe**，
   除非确认 av 兼容
2. **whisper 吞填充词**：纯 "um" 有漏检是模型行为不是 bug；声学层兜底在 ROADMAP P1-6
3. **whisper 连续语流只给逗号**：依赖标点断句会失效；连词意群断句规则在
   `sentences.py`（改阈值/词表先改 `test_sentences.py`）
4. **首次构建前端**：repo 不含 `frontend/dist`，clone 后必须 `npm run build`，
   否则 FastAPI 只出 API 没有 UI
5. **录音数据是隐私**：`backend/data/` 已 gitignore，别把用户录音提交进仓库
6. 前端时间戳点击回放统一"从目标时刻前 0.3~0.4s 开始播"（给出语境），改这个体验时
   注意 TimelineRibbon/TranscriptList/AnalysisPanel 三处一致

## 6. 下一步（按顺序）

1. P1-1 Say-it-better 重录对比（ROADMAP 有验收标准）——这是演示最出彩的一步
2. P1-2 SQLite + 历史趋势
3. 设 `OPENAI_API_KEY` 让 LLM 点评上线，对比两种点评质量调 `_SYSTEM_PROMPT`
4. 黑客松前用 `scripts/make_fixture.sh` 预录兜底音频，现场演示别赌实时 ASR
