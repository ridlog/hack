# HANDOFF · 交接文档

> 给下一位接手的开发者（或未来的自己）。目标：30 分钟内跑起来，30 分钟内理解全貌。
> 最后更新：2026-10-04 · 测试 110(pytest) + 63(vitest) 全绿 · 已上线 elo.aicervending.com

## -1. 要做什么功能？

**看 `docs/FEATURES.md`**——它是不带技术预设的功能说明与验收标准（现状基线 + F1–F10 待办
+ 价值观 + 明确不做的红线），专为新执行者迁移准备。本文件只负责"跑起来、懂架构、避坑"。

## 0. 现状快照

> 产品定位（2026-10 起）：**面向中文母语学生的英文演讲助手**——presentation/答辩/课堂演讲，
> 主打重铸自信与表现力训练；问答演练（答辩/面试官提问）为副场景。文案与 rubric 均以演讲优先。

- **能跑**：演讲/问答双场景录音复盘（转写→卡壳检测→韵律/眼神分析→教练报告），已上线 https://elo.aicervending.com
- **在跑**：`http://127.0.0.1:8000`（后台 uvicorn；重启方法见下）
- **代码**：https://github.com/ridlog/hack （main 分支，每个功能一个 commit）
- **LLM**：已接 OpenRouter GLM（`OPENAI_API_KEY` + `OPENAI_BASE_URL`），复盘页两阶段返回——
  转写与规则分析先出，深度点评后台生成自动替换；LLM 挂了自动回落规则引擎
- **F1 / F2**：英文改写旁「跟读这句」可本机听示范、重录和三段对比；「练习历史」显示当前浏览器的四项趋势及本周口头禅。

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
cd backend  && .venv/bin/python -m pytest -q     # 110 passed
cd frontend && npm test                          # 63 passed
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
5. **功能做完必须部署到 elo.aicervending.com 并线上验收**（rsync + rollout，见下）

## 4. 常见任务怎么做

### 接入 LLM（已接好，当前用 OpenRouter GLM）

```bash
# backend/.env 里已配置（模板见 .env.example）：
# OPENAI_API_KEY=sk-or-v1-...
# OPENAI_BASE_URL=https://openrouter.ai/api/v1
# ELO_LLM_MODEL=z-ai/glm-5.3-flash
```
提示词在 `backend/app/llm.py`（`_SYSTEM_PROMPT_BASE` + `_RUBRICS` 按场景分支；约束：
quote_en 必须逐字引用原文、英文结论与改写、why_zh ≤25 words、只输出 JSON；summary_zh/why_zh/fix_zh 仅保留历史字段名）。
LLM 是 slow 教练：两阶段返回，后台线程生成（并发信号量 3），失败自动回落规则引擎。

### 部署（每次功能完成后必做）

```bash
# Mac 上同步代码与前端产物
rsync -az --delete backend/app ubuntu@43.173.98.63:/opt/elo/backend/
rsync -az --delete frontend/dist ubuntu@43.173.98.63:/opt/elo/frontend/
# 只改前端时无需重启；改后端需重启 pod
ssh ubuntu@43.173.98.63 'sudo k3s kubectl -n elo rollout restart deploy/elo'
```
服务器配置在 `/opt/elo/backend/.env`（600 权限，不入库）。当前生效配置：
AssemblyAI `universal-3-5-pro` + OpenRouter GLM + 内测门禁（apt/iam-milkdragon）。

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
2. **whisper 吞填充词**：纯 "um" 有漏检是模型行为不是 bug；声学层兜底见 FEATURES F9
3. **whisper 连续语流只给逗号**：依赖标点断句会失效；连词意群断句规则在
   `sentences.py`（改阈值/词表先改 `test_sentences.py`）
4. **首次构建前端**：repo 不含 `frontend/dist`，clone 后必须 `npm run build`，
   否则 FastAPI 只出 API 没有 UI
5. **录音数据是隐私**：`backend/data/` 已 gitignore，别把用户录音提交进仓库
6. 前端时间戳点击回放统一"从目标时刻前 0.3~0.4s 开始播"（给出语境），改这个体验时
   注意 TimelineRibbon/TranscriptList/AnalysisPanel 三处一致
7. **现场录音必须转 WAV 再上传**：曾直接传 webm 原始块导致后端韵律分析崩溃
   （修复：`RecordView.finish` 统一 `blobToWavBlob`；后端对坏文件降级不 500）
8. **两阶段点评的竞态**：后台线程更新会话前，初始状态必须已落盘，否则线程结果被
   初始保存覆盖（`main.py` 内有注释；pytest 的时序会放大此问题，是它的功劳）
9. **async 端点里别跑同步阻塞**：`create_session` 必须保持 `def`（线程池），
   曾因 async + 同步轮询冻结整个事件循环——一个用户转写全站卡死
10. **AssemblyAI 参数**：`speech_models` 复数数组（单数已弃用）；`disfluencies` 是布尔值
    true；预录制模型线只有 universal-3-pro/2/3-5-pro（"3.6" 是流式版）；3-5-pro 仅 18 语种，
    中文/粤语阶段切回 universal-2
11. **个人历史不是共享内测账号的全部记录**：身份预检 / 登录建立浏览器专属签名 Cookie，
    新会话的 `_owner_id` 仅落盘，不回传。列表、详情、音频按归属隔离；旧无归属深链保留。
    `ELO_SECRET` 必须保持稳定，否则已有 Cookie 无法验证。清除 Cookie 或换浏览器不会同步历史。
12. **跟读与导航竞态**：重录只在本机内存，关闭面板必须停止自己申请的麦克风流并释放 Blob URL；
    主音频和跟读互斥。录音 / 解码期间保持 busy，异步提交回调绑定发起页面的导航版本，避免旧上传抢回界面。

## 6. 下一步

**F1、F2 已完成，下一项为 `docs/FEATURES.md` F3**（问题预演一键开练），每个 F# 独立交付。
注：`docs/ROADMAP.md` 的旧任务卡已被 FEATURES.md 取代，以 FEATURES.md 为准。
