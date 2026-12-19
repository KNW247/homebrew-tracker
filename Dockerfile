FROM python:3.12-slim

# Filled in by the release workflow. Local builds keep these defaults.
ARG VERSION=dev
ARG REVISION=unknown
ARG CREATED=unknown

# OCI image labels: https://github.com/opencontainers/image-spec/blob/main/annotations.md
LABEL org.opencontainers.image.title="Homebrew Competition Tracker" \
      org.opencontainers.image.description="Self-hosted tracker for homebrew beer competitions: entries, deadlines, bottles, scores and medals." \
      org.opencontainers.image.authors="Nic Templeton (https://github.com/nicatempleton)" \
      org.opencontainers.image.url="https://github.com/nicatempleton/homebrew-tracker" \
      org.opencontainers.image.source="https://github.com/nicatempleton/homebrew-tracker" \
      org.opencontainers.image.documentation="https://github.com/nicatempleton/homebrew-tracker#readme" \
      org.opencontainers.image.licenses="GPL-3.0-only" \
      org.opencontainers.image.vendor="Nic Templeton" \
      org.opencontainers.image.base.name="docker.io/library/python:3.12-slim" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DB_PATH=/app/data/homebrew.db \
    UPLOAD_DIR=/app/uploads

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

RUN groupadd -g 1000 appgroup \
    && useradd -u 1000 -g 1000 -m -s /bin/sh appuser \
    && mkdir -p /app/data /app/uploads \
    && chown -R appuser:appgroup /app

# GPL-3.0: ship the license text with the image.
COPY LICENSE /app/LICENSE
COPY --chown=appuser:appgroup app/ /app/app/

USER appuser

EXPOSE 8080
VOLUME ["/app/data", "/app/uploads"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=3)" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
