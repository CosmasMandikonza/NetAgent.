# NetAgent — Autonomous Service Quality Network for Kite AI

> The first trustless service discovery and reputation layer for the Kite agentic economy.

![Chain](https://img.shields.io/badge/Chain-Kite_AI_Testnet-22D3EE?style=flat-square)
![Solidity](https://img.shields.io/badge/Contracts-Solidity_0.8.24-363650?style=flat-square)
![Next.js](https://img.shields.io/badge/Dashboard-Next.js_14-0B0B0D?style=flat-square&logo=next.js)
![Python](https://img.shields.io/badge/Probe_Agent-Python_3.11-8B5CF6?style=flat-square&logo=python)
![x402](https://img.shields.io/badge/Payment-x402_EIP--3009-10B981?style=flat-square)

---

## What It Does

NetAgent solves a gap that no other project in this hackathon addresses: **agents on Kite can pay for services, but they have no quality signal before spending budget.**

Kite's ksearch is manually curated and closed. NetAgent is the open, autonomous alternative:

- **Probe Agents** continuously test x402 services with real Kite testnet micropayments — measuring latency, success rate, and quality on every call
- **On-chain attestations** record reliability, latency, and quality scores to the `NetAgentReputation` contract, where composite scores are computed trustlessly with a weighted formula (reliability 60% + quality 25% + speed 15%)
- **Registry API** is itself an x402 paid service — agents pay 0.001 KXUSD to query "who should I hire?", and the registry ranks services by on-chain reputation score
- **Consumer Agent** demonstrates the full loop: natural language task → registry query → multi-service pipeline (data extraction + fact-checking) → verifiable on-chain report with economic trace

Every step produces a Kite testnet transaction hash. Every score is verifiable on-chain. No manual curation, no off-chain databases that can be gamed.

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        NetAgent System Overview                         │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  ┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐    │
│  │  Probe Agent  │────▶│  Kite L1     │◀────│  Consumer Agent      │    │
│  │  (Python)     │     │  Testnet     │     │  (Python)            │    │
│  │  Port: —      │     │  Chain 2368  │     │  Port: 3004          │    │
│  └──────┬───────┘     └──────┬───────┘     └──────┬───────────────┘    │
│         │                    │                     │                     │
│   x402 payments       NetAgentReputation     x402 payments             │
│   + recordProbe()     Contract               + query + execute         │
│         │            (on-chain scores)             │                     │
│         │                    │                     │                     │
│  ┌──────▼───────┐     ┌─────▼────────┐     ┌─────▼────────────────┐   │
│  │ DataExtract  │     │ Registry API  │     │ FactCheck            │   │
│  │ Port: 3001   │     │ Port: 3003    │     │ Port: 3002           │   │
│  │ 0.01 KXUSD   │     │ 0.001 KXUSD   │     │ 0.005 KXUSD          │   │
│  └──────────────┘     └──────────────┘     └──────────────────────┘    │
│         │                    │                                          │
│         └────────┬───────────┘                                          │
│                  │                                                      │
│           ┌──────▼───────┐                                              │
│           │  Dashboard   │                                              │
│           │  Port: 3099  │                                              │
│           │  (Next.js)   │                                              │
│           └──────────────┘                                              │
│                                                                         │
│  ─── Data Flows ─────────────────────────────────────────────────────── │
│                                                                         │
│  Probe Agent ──x402──▶ DataExtract/FactCheck ──recordProbe()──▶ L1     │
│  Consumer   ──x402──▶ Registry ──recommend()──▶ ranked services       │
│  Consumer   ──x402──▶ DataExtract + FactCheck ──▶ verified report     │
│  Dashboard  ──REST──▶ Registry ──▶ live stats + event feed             │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system diagram.

## Prerequisites

| Tool | Version | Purpose |
|------|---------|---------|
| Node.js | 20+ | Services, dashboard, contract deployment |
| Python | 3.11+ | Probe agent, consumer agent |
| Docker + Compose | Latest | Running all services together |
| Kite testnet wallet | — | Funded with KXUSD (faucet + Kite team) |

## Quick Start

```bash
git clone https://github.com/YOUR_HANDLE/netagent && cd netagent

# 1. Setup environment and install dependencies
chmod +x scripts/setup.sh
./scripts/setup.sh

# 2. Fill in .env with your wallet private keys
#    (see .env.example for all required variables)
nano .env

# 3. Deploy contract + start all services
chmod +x scripts/deploy-and-register.sh
./scripts/deploy-and-register.sh

# 4. Open the dashboard
open http://localhost:3099
```

### Manual Start (without Docker)

```bash
# Terminal 1: Deploy contract
cd packages/contracts && npm install && npm run compile
npx hardhat run scripts/deploy.ts --network kite-testnet

# Terminal 2: Data Extract
cd packages/services/data-extract && npm run dev

# Terminal 3: Fact Check
cd packages/services/fact-check && npm run dev

# Terminal 4: Registry API
cd packages/registry-api && npm run dev

# Terminal 5: Consumer Agent
cd packages/consumer-agent && python -m src

# Terminal 6: Probe Agent
cd packages/probe-agent && python -m src

# Terminal 7: Dashboard
cd packages/dashboard && npm run dev
```

## On-Chain Deployment

The `NetAgentReputation` contract is deployed to Kite AI Testnet (chain ID 2368).

| Parameter | Value |
|-----------|-------|
| Contract | `NetAgentReputation` |
| Solidity | 0.8.24 |
| Chain | Kite AI Testnet (2368) |
| RPC | `https://rpc-testnet.gokite.ai` |
| Explorer | `https://testnet.kitescan.ai` |
| KXUSD Token | `0x1b7425d288ea676FCBc65c29711fccF0B6D5c293` |
| x402 Facilitator | `https://x402.pieverse.io` |

See [CONTRACTS.md](./CONTRACTS.md) for the full ABI, function signatures, and events.

## Services

| Service | Port | Price | Stack | Description |
|---------|------|-------|-------|-------------|
| DataExtract | 3001 | 0.01 KXUSD | Node.js + Express | Structured web data extraction (DuckDuckGo + Brave) |
| FactCheck | 3002 | 0.005 KXUSD | Node.js + Express | Claim verification with evidence (DuckDuckGo + optional Claude) |
| Registry API | 3003 | 0.001/0.002 KXUSD | Node.js + Express | On-chain service quality ranking (x402-gated premium endpoints) |
| Consumer Agent | 3004 | Free | Python 3.11 | Orchestrates full task pipeline (registry → extract → verify → report) |
| Probe Agent | — | Pays | Python 3.11 | Autonomous prober with x402 EIP-3009 payments + on-chain recording |
| Dashboard | 3099 | Free | Next.js 14 | Live monitoring UI with probe feed, health grid, on-chain proof panel |

See [API.md](./API.md) for all endpoints, request/response schemas, and x402 payment examples.

## x402 Payment Protocol

NetAgent implements the full x402 payment protocol using EIP-3009 `transferWithAuthorization` on the KXUSD token:

1. **Client** sends request to service endpoint
2. **Service** responds with `402 Payment Required` and payment parameters
3. **Client** signs an EIP-3009 `transferWithAuthorization` for the KXUSD amount
4. **Client** re-sends request with `X-PAYMENT` header (base64-encoded payload)
5. **Service** verifies payment via Pieverse facilitator with local EIP-712 fallback
6. **Service** executes request, returns data with `X-PAYMENT-RESPONSE` receipt header
7. **Service** logs probe result to `NetAgentReputation` contract (fire-and-forget)

All payments use real Kite testnet transactions. Every paid call produces a verifiable tx hash.

## Dashboard Pages

| Page | Path | Description |
|------|------|-------------|
| Live Network | `/` | Real-time probe feed, service health grid, network stats, sparklines |
| Service Registry | `/registry` | All registered services with scores and details |
| Economic Traces | `/traces` | Agent execution traces with step-by-step payment breakdown |
| On-Chain Proof | `/proof` | Full audit panel for judges — all on-chain probe attestations, contract info, live block, tx verification |
| Run Agent | `/run` | Execute agent tasks directly from the dashboard |

## Judging Criteria Coverage

| Criterion | Evidence |
|-----------|----------|
| **Agent Autonomy** | Probe agent runs indefinitely with zero human involvement — discovers services, makes payments, records results on-chain |
| **Real-World Applicability** | Service monitoring is a $3B+ market (Datadog, PagerDuty) — now for AI agents paying each other |
| **Novel Integration** | First on-chain reputation contract on Kite L1 testnet with composite scoring |
| **Developer Experience** | `docker-compose up`, fully documented, reproducible with one script |
| **Multi-agent Bonus** | 5 agent roles: Probe Agent × N, Registry, Consumer, DataExtract, FactCheck — all interacting via x402 |
| **Attestation Bonus** | Every probe result = on-chain `ProbeRecorded` event with service, probe, success, latency, quality, txRef, timestamp |

## Proof of Live Operation

Once deployed, probe the services and paste the tx hashes here:

```
1. 0x________________________________  (DataExtract probe)
2. 0x________________________________  (FactCheck probe)
3. 0x________________________________  (Registry recommend)
4. 0x________________________________  (Consumer pipeline step)
5. 0x________________________________  (Probe recorded on-chain)
```

All verifiable at `https://testnet.kitescan.ai/tx/<HASH>`.

## Project Structure

```
netagent/
├── packages/
│   ├── contracts/                  Solidity 0.8.24 (Hardhat)
│   │   ├── contracts/
│   │   │   └── NetAgentReputation.sol     On-chain reputation oracle
│   │   ├── scripts/deploy.ts              Deploy + authorize + register
│   │   └── test/                          49 passing tests
│   │
│   ├── probe-agent/                Python 3.11 asyncio prober
│   │   └── src/
│   │       ├── config.py                  Pydantic settings
│   │       ├── x402_client.py             EIP-3009 payment client
│   │       ├── contract_writer.py         On-chain recordProbe()
│   │       └── probe_loop.py              Main orchestration loop
│   │
│   ├── consumer-agent/             Python 3.11 task orchestrator
│   │   └── src/
│   │       ├── agent.py                   Pipeline orchestration
│   │       └── server.py                  FastAPI server (port 3004)
│   │
│   ├── services/
│   │   ├── data-extract/           Node.js Express (port 3001)
│   │   │   └── src/
│   │   │       ├── x402.ts                Payment middleware
│   │   │       ├── extractor.ts           DuckDuckGo + Brave search
│   │   │       ├── chainLog.ts            On-chain probe logging
│   │   │       └── index.ts               Express app
│   │   │
│   │   └── fact-check/             Node.js Express (port 3002)
│   │       └── src/
│   │           ├── x402.ts                Payment middleware
│   │           ├── verifier.ts            DuckDuckGo + Claude verification
│   │           ├── chainLog.ts            On-chain probe logging
│   │           └── index.ts               Express app
│   │
│   ├── registry-api/               Node.js Express (port 3003)
│   │   └── src/
│   │       ├── contractReader.ts          On-chain data with 30s cache
│   │       ├── recommender.ts             Budget-aware service ranking
│   │       └── index.ts                   Express + SSE feed
│   │
│   └── dashboard/                  Next.js 14 App Router (port 3099)
│       └── app/
│           ├── page.tsx                   Live Network (probe feed + health)
│           ├── registry/page.tsx          Service Registry
│           ├── traces/page.tsx            Economic Traces
│           ├── proof/page.tsx             On-Chain Proof (audit panel)
│           └── run/page.tsx               Run Agent
│
├── docker-compose.yml              All services with health checks
├── scripts/
│   ├── setup.sh                    Prerequisites + dependency install
│   └── deploy-and-register.sh      Full deploy + start
├── .env.example                    All environment variables
├── ARCHITECTURE.md                 Detailed system diagram
├── CONTRACTS.md                    Contract ABI + functions
├── API.md                          All endpoints + x402 examples
└── README.md                       This file
```

## Tech Stack

| Component | Technology |
|-----------|-----------|
| Smart Contracts | Solidity 0.8.24, Hardhat, EIP-3009 |
| Probe Agent | Python 3.11, asyncio, web3.py, aiohttp, Rich |
| Consumer Agent | Python 3.11, asyncio, aiohttp |
| Data Extract | Node.js 20, Express, TypeScript, ethers v6 |
| Fact Check | Node.js 20, Express, TypeScript, ethers v6 |
| Registry API | Node.js 20, Express, TypeScript, ethers v6 |
| Dashboard | Next.js 14, React 18, Tailwind CSS, Recharts, ethers v6 |
| Payments | x402 protocol, EIP-3009 transferWithAuthorization, KXUSD |
| Blockchain | Kite AI Testnet (chain ID 2368) |

## License

MIT
