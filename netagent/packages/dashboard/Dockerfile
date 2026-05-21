# ─── Multi-stage Dockerfile for NetAgent Dashboard (Next.js 14) ──────────────
# Stage 1: Install dependencies
# Stage 2: Build the application
# Stage 3: Production runner (minimal image)
# ─────────────────────────────────────────────────────────────────────────────

# ── Stage 1: Dependencies ────────────────────────────────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci 2>/dev/null || npm install

# ── Stage 2: Builder ─────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Next.js collects completely anonymous telemetry data — disable it
ENV NEXT_TELEMETRY_DISABLED=1

# Build-time env vars (must be set for next build to inline NEXT_PUBLIC_ vars)
ARG NEXT_PUBLIC_REGISTRY_URL=http://localhost:3003
ARG NEXT_PUBLIC_CONSUMER_AGENT_URL=http://localhost:3004
ARG NEXT_PUBLIC_KITE_EXPLORER_URL=https://testnet.kitescan.ai
ARG NEXT_PUBLIC_REPUTATION_CONTRACT=0x0000000000000000000000000000000000000000

ENV NEXT_PUBLIC_REGISTRY_URL=$NEXT_PUBLIC_REGISTRY_URL
ENV NEXT_PUBLIC_CONSUMER_AGENT_URL=$NEXT_PUBLIC_CONSUMER_AGENT_URL
ENV NEXT_PUBLIC_KITE_EXPLORER_URL=$NEXT_PUBLIC_KITE_EXPLORER_URL
ENV NEXT_PUBLIC_REPUTATION_CONTRACT=$NEXT_PUBLIC_REPUTATION_CONTRACT

RUN npm run build

# ── Stage 3: Runner ──────────────────────────────────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3099
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Copy standalone output (Next.js preserves the monorepo path structure)
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./packages/dashboard/.next/static
COPY --from=builder /app/public ./packages/dashboard/public

USER nextjs

EXPOSE 3099

CMD ["node", "packages/dashboard/server.js"]
