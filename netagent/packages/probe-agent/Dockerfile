# ─── NetAgent Probe Agent Dockerfile (Python 3.11) ───────────────────────────
FROM python:3.11-slim AS builder

WORKDIR /app

# Install build dependencies
RUN apt-get update && apt-get install -y --no-install-recommends gcc && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

# ── Runner ────────────────────────────────────────────────────────────────────
FROM python:3.11-slim AS runner
WORKDIR /app

# Copy installed packages from builder
COPY --from=builder /install /usr/local

# Copy application code
COPY src/ src/
COPY abi/ abi/

# Create non-root user
RUN groupadd -g 1001 probe && useradd -u 1001 -g probe -s /bin/bash probe
USER probe

CMD ["python", "-m", "src"]
