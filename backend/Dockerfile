# Production image for the FastAPI backend. Runtime deps only
# (requirements.txt) — pytest/etc. live in requirements-dev.txt and are
# not installed here.
FROM python:3.13-slim

WORKDIR /app

# Needed to run the deployment scripts (migrations/seed/refresh) from
# inside the container, e.g. `docker compose exec backend scripts/run_migrations.sh`.
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql-client \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY scripts ./scripts
RUN chmod +x scripts/*.sh

RUN useradd --create-home --uid 1000 appuser
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
