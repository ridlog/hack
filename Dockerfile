# ---- 前端构建 ----
FROM node:20-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

# ---- 后端运行 ----
FROM python:3.12-slim
WORKDIR /app
# ASR 依赖的系统库（ctranslate2 自带 wheel，无需额外 apt 包）
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend ./backend
COPY --from=frontend /app/frontend/dist ./frontend/dist

ENV ELO_DATA_DIR=/data \
    HF_HOME=/data/hf
VOLUME /data
EXPOSE 8000
# 首次以 local 模式启动会下载 whisper 模型到 /data/hf；云端模式无需下载
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--app-dir", "/app/backend"]
