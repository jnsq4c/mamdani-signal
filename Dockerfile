# Multi-stage production Dockerfile for Mamdani Signal (Cloud Run / Docker)
# Stage 1: Build React + Vite + Tailwind frontend SPA
FROM node:22-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# Stage 2: Hardened non-root Python 3.12 FastAPI + Google ADK runtime
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

WORKDIR /app

RUN groupadd --system appuser && useradd --system --gid appuser --home /app appuser

COPY backend/requirements.txt ./backend/requirements.txt
RUN grep -vE '^(pytest|pytest-asyncio)' ./backend/requirements.txt > /tmp/requirements-prod.txt \
    && pip install --no-cache-dir -r /tmp/requirements-prod.txt \
    && rm -f /tmp/requirements-prod.txt

COPY backend/main.py ./backend/main.py
COPY backend/agents/ ./backend/agents/
COPY backend/assets/ ./backend/assets/
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

RUN chown -R appuser:appuser /app
USER appuser

WORKDIR /app/backend
EXPOSE 8080

CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips='*'"]
