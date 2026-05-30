What We Built

NetAgent solves a critical gap in the Kite agentic economy: agents can pay for services, but they have no quality signal before spending budget. We built the trust layer — an autonomous, on-chain reputation system where probe agents continuously test x402 services and record verifiable quality attestations on Kite L1.

Core Components

1. NetAgentReputation Smart Contract (Solidity 0.8.24)
Deployed on Kite AI Testnet (chain ID 2368). Records probe results with a gas-efficient ring buffer (100 entries per service). Computes composite reputation scores on-chain using a weighted formula: reliability 60% + quality 25% + speed 15%, scored in basis points (0-10000). Includes health checks (score >= 5000 AND 3 of last 5 probes successful), probe authorization, and service registration. 49 passing Hardhat tests covering all edge cases.

2. Probe Agent (Python 3.11 asyncio)
Runs autonomously 24/7 with zero human involvement. Every 60 seconds, it reads all registered services from the on-chain contract, sends x402 EIP-3009 micropayments in KXUSD, probes each service endpoint, measures latency and quality, then records results to the contract via recordProbe(). Uses a semaphore-limited concurrency pool (3 parallel) for efficient probing.

3. Three x402-Paid Services (Node.js + Express)

DataExtract (port 3001, 0.01 KXUSD/call): Structured web data extraction via DuckDuckGo
FactCheck (port 3002, 0.005 KXUSD/call): Claim verification with evidence via DuckDuckGo + Claude
Registry API (port 3003, 0.001-0.002 KXUSD/call): On-chain service quality ranking with SSE event stream and budget-aware recommendations
All services implement the full x402 payment flow: 402 response → EIP-3009 transferWithAuthorization → Pieverse facilitator verification → local EIP-712 signature fallback → execution → on-chain probe logging. Every paid call produces a verifiable Kite testnet transaction hash.

4. Consumer Agent (Python 3.11)
Demonstrates the full agent loop: accepts a natural language task, queries the Registry for ranked services, orchestrates a multi-service pipeline (data extraction + fact-checking), and produces a verified report with full economic trace. Total cost per pipeline: ~0.016 KXUSD across 3 paid services.

5. Live Dashboard (Next.js 14)
Five-page monitoring UI: Live Network (real-time probe feed, service health grid, network stats), Service Registry (all registered services with scores), Economic Traces (step-by-step payment breakdown), On-Chain Proof (full audit panel for judges), and Run Agent (execute agent tasks from the dashboard). Built with the NetAgent dark design system — 5-layer backgrounds, teal/cyan accent, JetBrains Mono for probe data.

6. Interactive Pitch Deck
12-slide presentation targeting every Kite AI hackathon judging criterion with dedicated slides for Agent Autonomy, Developer Experience, Real-World Applicability, and Novelty/Creativity.

Judging Criteria Coverage

Agent Autonomy: The Probe Agent runs indefinitely with zero human involvement — discovering services, making payments, recording results on-chain. 5 autonomous agent roles interacting via x402.

Developer Experience: docker-compose up with health checks, one-click deploy scripts (setup.sh + deploy-and-register.sh), comprehensive documentation (README, ARCHITECTURE.md, CONTRACTS.md, API.md), 49 passing contract tests.

Real-World Applicability: Service monitoring is a $3B+ market (Datadog, PagerDuty). NetAgent brings this to the agentic economy where agents pay agents and need machine-speed quality signals.

Novel/Creativity: First on-chain reputation contract on Kite L1 testnet. First project combining x402 EIP-3009 payments + on-chain composite scoring + autonomous probe agents. The Registry API is itself an x402 service, creating a self-sustaining reputation economy.

On-Chain Deployment

All contracts and services target Kite AI Testnet (chain ID 2368, RPC https://rpc-testnet.gokite.ai). Payments use KXUSD (0x1b7425d288ea676FCBc65c29711fccF0B6D5c293) with EIP-3009 transferWithAuthorization. Verified via Pieverse facilitator (https://x402.pieverse.io/v2/verify) with local EIP-712 fallback.
