#!/usr/bin/env bash
# elo VPS 一键部署脚本（在服务器上以 root 或 sudo 用户执行）
# 用法: bash deploy_vps.sh
# 前提: Ubuntu/Debian 系，有公网 IP；域名 A 记录已指向本机
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/elo}"
REPO="${REPO:-git@github.com:ridlog/hack.git}"
DOMAIN="${DOMAIN:-elo.aicervending.com}"

echo "==> 1/6 系统依赖"
apt-get update -qq
apt-get install -y -qq curl git ca-certificates >/dev/null

echo "==> 2/6 Docker（若缺失）"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null 2>&1 || apt-get install -y -qq docker-compose-plugin >/dev/null

echo "==> 3/6 拉取代码到 $APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone "$REPO" "$APP_DIR"
fi
cd "$APP_DIR"

echo "==> 4/6 生成 backend/.env（已存在则跳过；请确认密钥后重启容器生效）"
if [ ! -f backend/.env ]; then
  cat > backend/.env <<EOF
# elo 生产配置（勿提交仓库）
ELO_ASR_PROVIDER=assemblyai
ASSEMBLYAI_API_KEY=在这里填入你的AssemblyAI-Key
ELO_BETA_USER=beta
ELO_BETA_PASSWORD=换一个新密码
ELO_SECRET=$(python3 -c "import secrets;print(secrets.token_hex(32))" 2>/dev/null || openssl rand -hex 32)
EOF
  chmod 600 backend/.env
  echo "!!! 已生成 backend/.env 模板 —— 编辑填入真实 ASSEMBLYAI_API_KEY 和密码，然后重跑本脚本"
fi

echo "==> 5/6 构建并启动"
docker compose up -d --build
sleep 3
curl -fsS http://127.0.0.1:8000/api/health && echo " ← 服务健康"

echo "==> 6/6 反向代理 Caddy（自动 HTTPS）"
if ! command -v caddy >/dev/null; then
  apt-get install -y -qq debian-keyring debian-archive-keyring >/dev/null
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -qq && apt-get install -y -qq caddy >/dev/null
fi
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
    reverse_proxy 127.0.0.1:8000
}
EOF
systemctl reload caddy 2>/dev/null || systemctl restart caddy

echo ""
echo "✅ 部署完成：https://$DOMAIN"
echo "   - 内测账号密码见 $APP_DIR/backend/.env"
echo "   - 更新发布: cd $APP_DIR && git pull && docker compose up -d --build"
echo "   - 日志: docker logs -f elo"
