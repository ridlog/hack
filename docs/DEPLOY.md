# 部署指南 · elo.aicervending.com

> **当前线上状态（2026-10-18）**：生产使用路径 D：VPS 上自托管 Zeabur/k3s，通过 hostPath 挂载 `/opt/elo/backend` 和 `/opt/elo/frontend`。已发布应用提交 `8d5b93b`（英文界面、纯色新设计、新 Logo、英文模型反馈）。
> **GitHub 推送不会自动发布**：目前没有已配置的仓库自动部署工作流。需要构建、同步文件并重启 Deployment；不要把 `git push main` 当成生产发布。
> 本次验收：线上 HTML 使用 `index-C0ig9Hiw.js` / `index-uG4SU3XB.css`；JS/CSS 均返回 200；`/api/health` 正常；服务 1/1 就绪；前端入口及 `llm.py` 的 SHA-256 与本地一致。浏览器自动预览超时，未进行登录后的真实录音验收。
> 发布前备份：`/opt/elo/releases/pre-8d5b93b.LTe8t8/app-and-frontend.tar.gz`，仅包含旧代码与前端构建，不包含账号配置和用户数据。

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

## 更新发布（当前生产：Zeabur/k3s hostPath）

以下操作从本机仓库执行，服务器连接使用现有 SSH 认证。先确认工作区和目标提交，运行前后端测试，再构建前端。

```bash
npm --prefix frontend run build

# 1. 备份生产代码与构建；不打包 .env 或 data。
ssh ubuntu@43.173.98.63 'mkdir -p /opt/elo/releases && backup_dir=$(mktemp -d /opt/elo/releases/predeploy.XXXXXX) && tar -czf "$backup_dir/app-and-frontend.tar.gz" -C /opt/elo backend/app frontend/dist && echo "$backup_dir"'

# 2. 同步应用代码和静态资源，保留旧 hash 文件供尚未刷新的页面加载。
rsync -az --exclude __pycache__ --exclude '*.pyc' backend/app/ ubuntu@43.173.98.63:/opt/elo/backend/app/
rsync -az --exclude index.html frontend/dist/ ubuntu@43.173.98.63:/opt/elo/frontend/dist/

# 3. 资源到位后再原子替换入口，并重启后端以应用 Python 变更。
rsync -az frontend/dist/index.html ubuntu@43.173.98.63:/opt/elo/frontend/.index-next.html
ssh ubuntu@43.173.98.63 'mv /opt/elo/frontend/.index-next.html /opt/elo/frontend/dist/index.html && sudo k3s kubectl -n elo rollout restart deploy/elo && sudo k3s kubectl -n elo rollout status deploy/elo --timeout=120s'

# 4. 验收入口、入口引用的 JS/CSS、Logo 和健康接口。
curl -fsS https://elo.aicervending.com/
curl -fsS https://elo.aicervending.com/api/health
```

不要同步或覆盖生产的 `/opt/elo/backend/.env`、`data/`、`.venv/`。如果未来修改 Python 依赖，需要另外评估服务器依赖与镜像 Python 版本兼容性。

需要回滚时，使用发布前已记录的备份包恢复 `backend/app`、`frontend/dist`，再重启同一个 Deployment 并验证健康接口。hostPath 部署回滚的是磁盘代码；仅执行 Kubernetes rollout undo 不会恢复文件。

前端入口设置 no-cache，资源文件名带 hash。发布成功后正常刷新即可获取新入口。

路径 A/C 的 Docker 部署才使用 `git pull && docker compose up -d --build`；不要在当前 k3s 服务器上混用另一套部署流程。

## 安全清单（公网前必查）

- [ ] `ELO_BETA_PASSWORD` 已换掉开发期默认值
- [ ] `ELO_SECRET` 已设置（否则每次重启所有登录失效）
- [ ] HTTPS 已启用（Caddy 自动 / Cloudflare 强制）
- [ ] 已知限制：登录接口暂无限速（内测规模可接受；公开注册前必须加）
- [ ] 录音属隐私数据：`/data` 卷不要公开，定期清理策略见 handoff.md
