# 部署指南 · elo.aicervending.com

> **当前线上状态（2026-10-03）**：已部署并通过全链路验证。实际采用**路径 D（VPS 上自托管 Zeabur/k3s）**：
> venv 装依赖 + hostPath Pod + Service/Ingress，Zeabur 网关自动签发 Let's Encrypt 证书。
> 实测占用 63Mi 内存 / 127M 磁盘。清单见 [deploy/k8s.yaml](../deploy/k8s.yaml)（含完整步骤注释）。

## 目标：把 elo 部署到 `elo.aicervending.com`，带内测门禁。

## 通用准备（任何路径都要做）

1. **服务器/运行环境**上 clone 仓库：
   ```bash
   git clone git@github.com:ridlog/hack.git && cd hack
   ```
2. **配置** `backend/.env`（参考 `.env.example`）：
   ```bash
   ELO_ASR_PROVIDER=assemblyai      # VPS 通常没有 GPU，云端转写是正确默认
   ASSEMBLYAI_API_KEY=你的key
   ELO_BETA_USER=beta               # 内测门禁（不设则无门禁）
   ELO_BETA_PASSWORD=改一个新密码    # 不要用开发期的密码！
   ELO_SECRET=python3 -c "import secrets;print(secrets.token_hex(32))" 的输出
   OPENAI_API_KEY=                  # 可选：LLM 深度点评
   ```
3. **构建并启动**（Docker 是最省事的；也可参考 handoff.md 手动跑）：
   ```bash
   docker compose up -d --build
   curl http://127.0.0.1:8000/api/health   # 应返回 {"ok":true,...}
   ```

## 路径 A：你有 VPS / 云服务器（推荐）

1. **DNS**：到 aicervending.com 的 DNS 管理里加一条记录
   - 类型 `A`，主机记录 `elo`，值 = 服务器公网 IP（或 `CNAME` 指向服务器域名）
2. **反向代理 + HTTPS**（推荐 Caddy，两行配置自动签发证书）：
   ```bash
   # /etc/caddy/Caddyfile
   elo.aicervending.com {
       reverse_proxy 127.0.0.1:8000
   }
   ```
   然后 `sudo systemctl reload caddy`。用 nginx 则需要 certbot 手动签证书。
3. 验证：浏览器打开 `https://elo.aicervending.com` → 应看到内测登录页。

**注意**：docker-compose 已把 8000 端口绑在 `127.0.0.1`，只有反代能访问，不要改成 0.0.0.0。

## 路径 B：没有服务器，用这台 Mac + Cloudflare Tunnel（最快上线）

前提：aicervending.com 的 DNS 托管在 Cloudflare（若在别处需先改 NS 或用路径 A/C）。

```bash
brew install cloudflared
cloudflared tunnel login                        # 浏览器授权
cloudflared tunnel create elo
cloudflared tunnel route dns elo elo.aicervending.com   # 自动建 CNAME
cloudflared tunnel run --url http://127.0.0.1:8000 elo
```
验证 `https://elo.aicervending.com`。生产常驻：`cloudflared service install` 或
launchd。**局限**：Mac 关机 = 网站下线，只适合内测期。

## 路径 C：PaaS（Render / Fly.io / Railway，无需自管服务器）

1. 平台里选 "Deploy from GitHub"（本仓库有 Dockerfile，可直接用）
2. 环境变量在平台面板配置（同"通用准备"第 2 步，**不要**上传 .env 文件）
3. 挂一个持久卷到 `/data`（会话与模型缓存）
4. 平台给 `xxx.render.com` 之类域名 → 在 DNS 把 `elo.aicervending.com` CNAME 过去
5. 免费档会休眠，冷启动约 30s+；付费档常驻

## 更新发布

```bash
git pull && docker compose up -d --build     # 镜像重建 + 滚动重启
```
前端已做 no-cache 策略（index.html 禁缓存、assets 带 hash 长缓存），发新版用户刷新即生效。

## 安全清单（公网前必查）

- [ ] `ELO_BETA_PASSWORD` 已换掉开发期默认值
- [ ] `ELO_SECRET` 已设置（否则每次重启所有登录失效）
- [ ] HTTPS 已启用（Caddy 自动 / Cloudflare 强制）
- [ ] 已知限制：登录接口暂无限速（内测规模可接受；公开注册前必须加）
- [ ] 录音属隐私数据：`/data` 卷不要公开，定期清理策略见 handoff.md
