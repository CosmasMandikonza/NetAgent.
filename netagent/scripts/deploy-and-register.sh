#!/usr/bin/env bash
# ─── NetAgent Deploy & Register Script ───────────────────────────────────────
# Deploys the NetAgentReputation contract to Kite testnet, authorizes the probe
# agent, registers services, then starts all Docker services.
# Usage: ./scripts/deploy-and-register.sh
# ──────────────────────────────────────────────────────────────────────────────
set -euo pipefail

BOLD='\033[1m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
RED='\033[0;31m'
YELLOW='\033[0;33m'
NC='\033[0m'

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$REPO_ROOT/.env"

echo -e "${BOLD}${CYAN}"
echo "╔══════════════════════════════════════════════════════════════════╗"
echo "║       NetAgent — Deploy & Register on Kite AI Testnet          ║"
echo "╚══════════════════════════════════════════════════════════════════╝"
echo -e "${NC}"

# ─── Load .env ────────────────────────────────────────────────────────────────
if [ ! -f "$ENV_FILE" ]; then
    echo -e "${RED}Error: .env not found. Run ./scripts/setup.sh first.${NC}"
    exit 1
fi

set -a
source "$ENV_FILE"
set +a

# ─── Validate critical env vars ──────────────────────────────────────────────
echo -e "${BOLD}[1/6] Validating environment...${NC}"

MISSING=()
for VAR in PROBE_AGENT_PRIVATE_KEY DATA_EXTRACT_WALLET FACT_CHECK_WALLET KITE_RPC_URL; do
    if [ -z "${!VAR:-}" ]; then
        MISSING+=("$VAR")
    fi
done

if [ ${#MISSING[@]} -gt 0 ]; then
    echo -e "${RED}Missing required env vars: ${MISSING[*]}${NC}"
    echo -e "Fill them in ${BOLD}.env${NC} before running this script."
    exit 1
fi

echo -e "  ${GREEN}✓${NC} Environment validated"

# ─── Compile contracts ───────────────────────────────────────────────────────
echo -e "${BOLD}[2/6] Compiling contracts...${NC}"
cd "$REPO_ROOT/packages/contracts"

if [ ! -d "node_modules" ]; then
    npm install
fi

npm run compile
echo -e "  ${GREEN}✓${NC} Contracts compiled"

# ─── Deploy to Kite testnet ──────────────────────────────────────────────────
echo -e "${BOLD}[3/6] Deploying NetAgentReputation to Kite testnet...${NC}"

DEPLOY_OUTPUT=$(npx hardhat run scripts/deploy.ts --network kite-testnet 2>&1)
echo "$DEPLOY_OUTPUT"

# Extract contract address from deployment output
CONTRACT_ADDRESS=$(echo "$DEPLOY_OUTPUT" | grep -oP '0x[a-fA-F0-9]{40}' | tail -1)

if [ -z "$CONTRACT_ADDRESS" ]; then
    echo -e "${RED}Failed to extract contract address from deployment output.${NC}"
    echo -e "Look for the address in the output above and set REPUTATION_CONTRACT_ADDRESS in .env manually."
    exit 1
fi

echo -e "  ${GREEN}✓${NC} Contract deployed at: ${BOLD}${CONTRACT_ADDRESS}${NC}"

# ─── Update .env with contract address ───────────────────────────────────────
echo -e "${BOLD}[4/6] Updating .env with contract address...${NC}"

if [[ "$OSTYPE" == "darwin"* ]]; then
    sed -i '' "s/^REPUTATION_CONTRACT_ADDRESS=.*/REPUTATION_CONTRACT_ADDRESS=$CONTRACT_ADDRESS/" "$ENV_FILE"
else
    sed -i "s/^REPUTATION_CONTRACT_ADDRESS=.*/REPUTATION_CONTRACT_ADDRESS=$CONTRACT_ADDRESS/" "$ENV_FILE"
fi

echo -e "  ${GREEN}✓${NC} .env updated with REPUTATION_CONTRACT_ADDRESS=$CONTRACT_ADDRESS"

# Re-source to pick up the new value
set -a
source "$ENV_FILE"
set +a

# ─── Start x402 services first ───────────────────────────────────────────────
echo -e "${BOLD}[5/6] Starting Docker services...${NC}"

cd "$REPO_ROOT"

echo "  Starting data-extract and fact-check..."
docker compose up -d data-extract fact-check 2>/dev/null || \
    docker-compose up -d data-extract fact-check 2>/dev/null

echo "  Waiting for health checks (5s)..."
sleep 5

echo "  Starting registry-api and consumer-agent..."
docker compose up -d registry-api consumer-agent 2>/dev/null || \
    docker-compose up -d registry-api consumer-agent 2>/dev/null

echo "  Waiting for registry to initialize (3s)..."
sleep 3

echo "  Starting probe-agent and dashboard..."
docker compose up -d probe-agent dashboard 2>/dev/null || \
    docker-compose up -d probe-agent dashboard 2>/dev/null

echo -e "  ${GREEN}✓${NC} All services started"

# ─── Print summary ───────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}──────────────────────────────────────────────────────────────────${NC}"
echo -e "${GREEN}${BOLD}Deployment complete!${NC}"
echo ""
echo -e "${BOLD}Contract:${NC}"
echo -e "  Address:  ${CYAN}${CONTRACT_ADDRESS}${NC}"
echo -e "  Explorer: ${CYAN}https://testnet.kitescan.ai/address/${CONTRACT_ADDRESS}${NC}"
echo ""
echo -e "${BOLD}Services:${NC}"
echo -e "  DataExtract:  ${CYAN}http://localhost:3001${NC}  (0.01 KXUSD/call)"
echo -e "  FactCheck:    ${CYAN}http://localhost:3002${NC}  (0.005 KXUSD/call)"
echo -e "  Registry API: ${CYAN}http://localhost:3003${NC}  (0.001 KXUSD/recommend)"
echo -e "  Consumer:     ${CYAN}http://localhost:3004${NC}  (free orchestration)"
echo -e "  Dashboard:    ${CYAN}http://localhost:3099${NC}  (monitoring UI)"
echo ""
echo -e "${BOLD}Next:${NC}"
echo -e "  • Open ${CYAN}http://localhost:3099${NC} to view the live dashboard"
echo -e "  • Check probe agent logs: ${CYAN}docker compose logs -f probe-agent${NC}"
echo -e "  • Verify on KiteScan: ${CYAN}https://testnet.kitescan.ai/address/${CONTRACT_ADDRESS}${NC}"
echo ""
