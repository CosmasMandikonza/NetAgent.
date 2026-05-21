# ─── NetAgent Consumer Agent Dockerfile (Python 3.11) ────────────────────────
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

# Create non-root user
RUN groupadd -g 1001 agent && useradd -u 1001 -g agent -s /bin/bash agent
USER agent

EXPOSE 3004

CMD ["python", "-m", "src"]
