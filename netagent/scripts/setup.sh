#!/usr/bin/env bash
# ─── NetAgent Setup Script ───────────────────────────────────────────────────
# Validates prerequisites, installs dependencies, and prepares the environment.
# Usage: chmod +x scripts/setup.sh && ./scripts/setup.sh
# ──────────────────────────────────────────────────────────────────────────────
set -euo pipefail

BOLD='\033[1m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
RED='\033[0;31m'
YELLOW='\033[0;33m'
NC='\033[0m'

echo -e "${BOLD}${CYAN}"
echo "╔══════════════════════════════════════════════════════════════════╗"
echo "║          NetAgent — Autonomous Service Quality Network          ║"
echo "║                    Environment Setup                            ║"
echo "╚══════════════════════════════════════════════════════════════════╝"
echo -e "${NC}"

ERRORS=0

# ─── 1. Check Node.js 20+ ────────────────────────────────────────────────────
echo -e "${BOLD}[1/5] Checking Node.js...${NC}"
if command -v node &>/dev/null; then
    NODE_VERSION=$(node -v | sed 's/v//' | cut -d. -f1)
    if [ "$NODE_VERSION" -ge 20 ]; then
        echo -e "  ${GREEN}✓${NC} Node.js $(node -v)"
    else
        echo -e "  ${RED}✗${NC} Node.js $(node -v) — version 20+ required"
        ERRORS=$((ERRORS + 1))
    fi
else
    echo -e "  ${RED}✗${NC} Node.js not found. Install from https://nodejs.org"
    ERRORS=$((ERRORS + 1))
fi

# ─── 2. Check Python 3.11+ ───────────────────────────────────────────────────
echo -e "${BOLD}[2/5] Checking Python...${NC}"
if command -v python3 &>/dev/null; then
    PY_VERSION=$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
    PY_MAJOR=$(echo "$PY_VERSION" | cut -d. -f1)
    PY_MINOR=$(echo "$PY_VERSION" | cut -d. -f2)
    if [ "$PY_MAJOR" -ge 3 ] && [ "$PY_MINOR" -ge 11 ]; then
        echo -e "  ${GREEN}✓${NC} Python $PY_VERSION"
    else
        echo -e "  ${RED}✗${NC} Python $PY_VERSION — version 3.11+ required"
        ERRORS=$((ERRORS + 1))
    fi
else
    echo -e "  ${RED}✗${NC} Python 3 not found. Install from https://python.org"
    ERRORS=$((ERRORS + 1))
fi

# ─── 3. Check Docker ─────────────────────────────────────────────────────────
echo -e "${BOLD}[3/5] Checking Docker...${NC}"
if command -v docker &>/dev/null; then
    echo -e "  ${GREEN}✓${NC} Docker $(docker --version | grep -oP '\d+\.\d+\.\d+')"
    if command -v docker-compose &>/dev/null || docker compose version &>/dev/null; then
        echo -e "  ${GREEN}✓${NC} Docker Compose available"
    else
        echo -e "  ${YELLOW}!${NC} Docker Compose not found — install docker-compose-plugin"
        ERRORS=$((ERRORS + 1))
    fi
else
    echo -e "  ${RED}✗${NC} Docker not found. Install from https://docker.com"
    ERRORS=$((ERRORS + 1))
fi

# ─── 4. Create .env from example ─────────────────────────────────────────────
echo -e "${BOLD}[4/5] Setting up environment...${NC}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [ ! -f "$REPO_ROOT/.env" ]; then
    cp "$REPO_ROOT/.env.example" "$REPO_ROOT/.env"
    echo -e "  ${GREEN}✓${NC} Created .env from .env.example"
    echo -e "  ${YELLOW}⚠${NC} ${BOLD}You MUST fill in .env with your wallet private keys before deploying!${NC}"
else
    echo -e "  ${GREEN}✓${NC} .env already exists"
fi

# ─── 5. Install dependencies ─────────────────────────────────────────────────
echo -e "${BOLD}[5/5] Installing dependencies...${NC}"

# Root npm install (workspaces)
cd "$REPO_ROOT"
if [ ! -d "node_modules" ]; then
    echo "  Installing root npm dependencies..."
    npm install 2>/dev/null || { echo -e "  ${RED}✗${NC} Root npm install failed"; ERRORS=$((ERRORS + 1)); }
else
    echo -e "  ${GREEN}✓${NC} Root node_modules exists (run 'npm install' to update)"
fi

# Contracts
if [ -d "packages/contracts" ] && [ ! -d "packages/contracts/node_modules" ]; then
    echo "  Installing contracts dependencies..."
    cd "$REPO_ROOT/packages/contracts" && npm install 2>/dev/null || true
fi

# Python agents
for AGENT in probe-agent consumer-agent; do
    if [ -d "$REPO_ROOT/packages/$AGENT" ] && [ -f "$REPO_ROOT/packages/$AGENT/requirements.txt" ]; then
        if ! python3 -c "import aiohttp" &>/dev/null; then
            echo "  Installing $AGENT Python dependencies..."
            pip3 install -r "$REPO_ROOT/packages/$AGENT/requirements.txt" 2>/dev/null || true
        fi
    fi
done

echo ""
echo -e "${BOLD}──────────────────────────────────────────────────────────────────${NC}"

if [ "$ERRORS" -gt 0 ]; then
    echo -e "${RED}${BOLD}Found $ERRORS error(s). Fix them before proceeding.${NC}"
    exit 1
fi

echo -e "${GREEN}${BOLD}All prerequisites met!${NC}"
echo ""
echo -e "Next steps:"
echo -e "  ${CYAN}1.${NC} Fill in ${BOLD}.env${NC} with your wallet private keys and contract address"
echo -e "  ${CYAN}2.${NC} Deploy the reputation contract:  ${BOLD}npm run deploy:contract${NC}"
echo -e "  ${CYAN}3.${NC} Or run the full deployment:     ${BOLD}./scripts/deploy-and-register.sh${NC}"
echo ""
