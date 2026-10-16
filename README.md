# elo · 英文演讲教练

面向**中文母语学生**的英文演讲助手（public speaking / presentation / 答辩）：
录下你的演讲，elo 标出每一个卡壳的瞬间——填充词、低头看稿、语调单调、无效停顿——
并给出**引用原句**的英文点评与可直接替换的地道表达，帮你在讲台上重铸自信。

> 差异化定位：Yoodli 数得出你说了几个 "um"，elo 懂你为什么说 "um" —— 因为你在大脑里翻译。

## 文档导航

| 文档 | 内容 |
|---|---|
| [handoff.md](handoff.md) | **交接文档**：从零跑起来、代码导览、开发工作流、已知坑 |
| [docs/FEATURES.md](docs/FEATURES.md) | **功能说明与待办**：现状基线 + F1–F10 功能卡（行为/验收标准），迁移用 |
| [docs/PRD.md](docs/PRD.md) | 产品需求：定位、人群、竞品摘要、功能清单与优先级、交互原则 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 架构：技术栈、数据流、数据模型、设计决策、已知限制 |
| [docs/API.md](docs/API.md) | API 契约：端点、请求/响应示例、环境变量 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | P1 任务卡（含验收标准）与 P2 储备 |
| [docs/DEPLOY.md](docs/DEPLOY.md) | 部署到 elo.aicervending.com：三条路径 + 安全清单 |

## P0 已实现功能

| 功能 | 说明 |
|---|---|
| 流式录音 + 词级时间戳转写 | 浏览器录音 → WAV 上传 → faster-whisper 本地识别（不依赖 ffmpeg/PyAV） |
| 不连贯检测 | 纯填充词（um/uh/嗯/呃）、拉长音（emmmm）、弱化词（like/you know/actually）、停顿（≥1.2s） |
| 重复用语检测 | 同词连用（"Yeah. Yeah. Yeah."）、句式依赖（连续 N 句以 And 开头）、高频依赖词 |
| 逻辑分析（LLM 可选） | quote→why→fix 三段式教练卡片；结论中文、改写英文；无 API key 时规则引擎兜底 |
| 卡壳时间轴 | 彩色刻度标注停顿/填充/重复，**点击回放卡住的那一秒** |
| 逐句转写视图 | 时间戳点播回放，填充词波浪线高亮，停顿位置插入提示 |
| 教练卡片流 | 00 小结 / 01 做得好 / 02 需要改进（含"试着这样说"）/ 03 追问预演 |
| 深链分享 | 复盘页支持 `?s=<sessionId>` 直达 |

## 当前界面（2026-10-17）

界面与新生成的教练反馈使用英文。开始页仅保留场景、题目及录音/上传/摄像头操作；采用白色面板与蓝色主按钮的浅色纯色主题。摄像头在表单上方大尺寸预览，取消镜像。复盘页统一左右对齐，音频播放/定位/拖动时逐句转写同步高亮，历史报告保留原语言。设计规范见 [DESIGN.md](DESIGN.md)。Logo 的 [SVG](docs/assets/brand/elo-logo.svg) 与 [透明 PNG](docs/assets/brand/elo-logo.png) 可直接使用。

## 运行

```bash
# 后端（首次已装好 venv）
cd backend
.venv/bin/python -m uvicorn app.main:create_app --factory --port 8000
# 打开 http://127.0.0.1:8000 （前端已构建，由 FastAPI 直接托管）

# 前端开发模式（热更新，可选）
cd frontend && npm run dev   # http://localhost:5173，/api 代理到 8000

# 重新构建前端
cd frontend && npm run build
```

### 环境变量

| 变量 | 说明 |
|---|---|
| `ELO_ASR_PROVIDER` | `local`（默认，本地 whisper）或 `assemblyai`（云端 Universal，保留填充词，召回更高） |
| `ASSEMBLYAI_API_KEY` | provider=assemblyai 时必填；新账户有免费额度 |
| `OPENAI_API_KEY` | 设置后启用 LLM 深度点评（OpenAI 兼容接口） |
| `OPENAI_BASE_URL` | 自定义接入点（默认 `https://api.openai.com/v1`） |
| `ELO_LLM_MODEL` | 模型名（默认 `gpt-4o-mini`） |
| `ELO_ASR_MODEL` | 本地 whisper 模型（默认 `base.en`，可选 `small.en` 提升填充词保留） |
| `ELO_FAKE_ASR=1` | 离线演示模式，跳过语音识别 |
| `ELO_DATA_DIR` | 会话数据目录（默认 `backend/data`） |

## 测试（TDD）

全部功能先写测试后实现：

```bash
cd backend  && .venv/bin/python -m pytest -q     # 43 passed
cd frontend && npm test                          # 10 passed
```

覆盖：句子切分（标点/间隔/连词意群）、不连贯检测、重复检测、语速统计、引擎编排、
启发式教练、LLM 客户端（JSON 解析/容错）、API 全流程、WAV 编码/混音/重采样、
时间轴刻度布局、转写高亮分组。

## 真实语音冒烟

```bash
zsh backend/scripts/make_fixture.sh          # macOS say 生成含填充词的测试音频
cd backend && .venv/bin/python scripts/smoke_real_asr.py /tmp/elo_demo.wav
```

实测检出：3 个填充词（Um/Um/M）、2 个弱化词（like / you know）、And 句式依赖 ×3、
弱结尾 "yeah."，净语速 149 wpm。

## 黑客松演示剧本（3 分钟）

1. 放 10 秒卡壳录音痛点开场（预录）；
2. 现场录一段 30 秒自我介绍 → 复盘页；
3. 点击时间轴刻度回放"卡住的那一秒"（评委记忆点）；
4. 展示教练卡片：引用原句 → 中文问题 → 英文改写（品质证明）；
5. 收尾讲市场：ELSA 5000 万用户验证人群、Yoodli 1370 万美元 A 轮验证赛道，
   交叉空位只有我们；只做练习、不做面试实时提词。

## 已知限制与路线图

- 纯填充词的检出率受 ASR 影响（whisper 会吞掉部分 "um"）；拉长音与停顿检测可兜底，
  P1 可加声学层（silero-vad + 延长音检测）。
- P1：卡壳瞬间完整轨道、Say-it-better 重录 A/B 对比、重答对比、历史趋势仪表板、
  逻辑链（STAR）可视化、免费额度与分享报告。
- P2：中式直译/衔接词缺口检测（非母语护城河）、语气声学分析、发音跟读打分、
  AI 面试官角色扮演、中文/粤语本地化、B 端（高校就业中心/留学机构）。
