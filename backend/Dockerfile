FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# 只装生产依赖：pytest/httpx 等由本机开发环境的 dev extra 提供
# PIP_INDEX_URL 可由 build-arg 注入国内镜像源，默认仍用 PyPI 官方源
ARG PIP_INDEX_URL=https://pypi.org/simple
COPY pyproject.toml ./
COPY app/ ./app/
RUN pip install --no-cache-dir --index-url "$PIP_INDEX_URL" .

COPY alembic.ini ./

EXPOSE 8000

# 每次启动先跑幂等迁移，再起服务；SQLite 数据通过卷挂载到 /data
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
