FROM node:24-slim AS frontend-build

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim

ENV DATA_DIR=/app/data \
    DB_PATH=/app/var/talentops.db \
    PORT=8000 \
    PYTHONUNBUFFERED=1 \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:$PATH"

WORKDIR /app/backend
RUN python -m pip install --no-cache-dir uv==0.13.14
COPY backend/pyproject.toml backend/uv.lock ./
COPY backend/talentops/ ./talentops/
RUN uv sync --frozen --no-dev

WORKDIR /app
COPY data/ ./data/
COPY --from=frontend-build /app/frontend/dist/ ./frontend/dist/
RUN mkdir -p /app/var

EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn talentops.api:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
