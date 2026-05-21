# NetAgent — Architecture

## System Overview

NetAgent is a five-layer autonomous service quality network. Each layer operates independently and communicates through well-defined interfaces: REST APIs with x402 payment headers, and on-chain smart contract calls.

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                            LAYER 5: PRESENTATION                                │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │                        Dashboard (Next.js 14)                              │ │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐       │ │
│  │  │   Live   │ │ Registry │ │  Traces  │ │  Proof   │ │ Run Agent│       │ │
│  │  │ Network  │ │  Table   │ │ Timeline │ │  Audit   │ │  Task    │       │ │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘       │ │
│  │  Data: REST polling (30s) + SSE probe feed from Registry API             │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
│                                     │ REST / SSE                                │
│                                     ▼                                           │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│ │                            LAYER 4: ORCHESTRATION                            │ │
│  │                                                                            │ │
│  │  ┌─────────────────────┐  ┌─────────────────────┐                         │ │
│  │  │   Consumer Agent    │  │    Probe Agent       │                         │ │
│  │  │   (Python 3.11)     │  │   (Python 3.11)     │                         │ │
│  │  │                     │  │                      │                         │ │
│  │  │  Task → Registry    │  │  Loop every 60s:     │                         │ │
│  │  │  Query → Extract    │  │  1. Read services    │                         │ │
│  │  │  → FactCheck →      │  │  2. x402 pay + probe │                         │ │
│  │  │  → Synthesize       │  │  3. Record on-chain  │                         │ │
│  │  │  → Report + Trace   │  │  4. Rich terminal UI │                         │ │
│  │  └─────────┬───────────┘  └──────────┬──────────┘                         │ │
│  └────────────┼─────────────────────────┼─────────────────────────────────────┘ │
│               │ x402 payments           │ x402 payments + recordProbe()         │
│               ▼                         ▼                                        │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│ │                          LAYER 3: X402 SERVICES                              │ │
│  │                                                                            │ │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐            │ │
│  │  │ DataExtract  │  │  FactCheck   │  │    Registry API      │            │ │
│  │  │ Port: 3001   │  │  Port: 3002  │  │    Port: 3003        │            │ │
│  │  │              │  │              │  │                      │            │ │
│  │  │ 0.01 KXUSD   │  │ 0.005 KXUSD  │  │ 0.001 recommend     │            │ │
│  │  │ per call     │  │ per call      │  │ 0.002 full report   │            │ │
│  │  │              │  │              │  │                      │            │ │
│  │  │ DuckDuckGo   │  │ DuckDuckGo   │  │ On-chain reads      │            │ │
│  │  │ + Brave      │  │ + Claude     │  │ + 30s cache         │            │ │
│  │  │ + TF score   │  │ + heuristic  │  │ + SSE feed          │            │ │
│  │  └──────────────┘  └──────────────┘  └──────────────────────┘            │ │
│  │                                                                          │ │
│  │  All services: x402 middleware → verify EIP-3009 → serve → log to chain  │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
│                                     │ read/write                               │
│                                     ▼                                           │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│ │                          LAYER 2: SMART CONTRACT                             │ │
│  │                                                                            │ │
│  │  ┌──────────────────────────────────────────────────────────────────────┐ │ │
│  │  │                   NetAgentReputation.sol                             │ │ │
│  │  │                                                                      │ │ │
│  │  │  State:                                                              │ │ │
│  │  │  • serviceRecords (name, endpoint, category, wallet, active)        │ │ │
│  │  │  • serviceStats (totalProbes, successCount, latency, quality)       │ │ │
│  │  │  • probeHistory (ring buffer, 100 per service)                      │ │ │
│  │  │  • authorizedProbes (mapping)                                       │ │ │
│  │  │                                                                      │ │ │
│  │  │  Score: reliability×0.6 + quality×0.25 + speed×0.15 (0–10000 bps)  │ │ │
│  │  │  Speed: <300ms→10000, <1s→7000, <3s→4000, else→1000                │ │ │
│  │  │                                                                      │ │ │
│  │  │  Events: ProbeRecorded, ServiceRegistered, ServiceStatusChanged     │ │ │
│  │  └──────────────────────────────────────────────────────────────────────┘ │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
│                                     │ deploys to                                │
│                                     ▼                                           │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│ │                          LAYER 1: BLOCKCHAIN                                 │ │
│  │                                                                            │ │
│  │  ┌──────────────────────────────────────────────────────────────────────┐ │ │
│  │  │                      Kite AI Testnet                                 │ │ │
│  │  │                                                                      │ │ │
│  │  │  Chain ID: 2368                                                     │ │ │
│  │  │  RPC: https://rpc-testnet.gokite.ai                                │ │ │
│  │  │  Explorer: https://testnet.kitescan.ai                             │ │ │
│  │  │  KXUSD: 0x1b7425d288ea676FCBc65c29711fccF0B6D5c293                │ │ │
│  │  │  Block time: ~12s                                                   │ │ │
│  │  └──────────────────────────────────────────────────────────────────────┘ │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────────────┘
```

## x402 Payment Flow (Detailed)

Every paid service call follows this exact sequence:

```
Client (Probe/Consumer Agent)           Service (DataExtract/FactCheck/Registry)
─────────────────────────────           ────────────────────────────────────────

1. GET /api/extract?q=...
   (no X-PAYMENT header)
                       ──────────────▶

                                      2. 402 Payment Required
                                         X-PAYMENT-VERSION: 1
                                         Body: { accepts: [{
                                           scheme: "gokite-aa",
                                           network: "kite-testnet",
                                           maxAmountRequired: "10000000000000000",
                                           resource: "http://...",
                                           payTo: "0x...",
                                           asset: "0x1b74..."
                                         }]}

                       ◀──────────────

3. Sign EIP-3009 transferWithAuthorization
   (from=agent_wallet, to=service_wallet,
    value=0.01 KXUSD, validAfter=now,
    validBefore=now+5min)

4. GET /api/extract?q=...
   X-PAYMENT: base64({
     signature: "0x...",
     payload: { transferWithAuthorization: {...} }
   })
                       ──────────────▶

                                      5. Verify payment:
                                         a. POST facilitator /v2/verify
                                         b. If facilitator fails →
                                            Local EIP-712 signature check
                                         c. Check nonce uniqueness (LRU Set)

                                      6. Execute request
                                         (DuckDuckGo/Brave search, etc.)

                                      7. Log probe to contract:
                                         recordProbe(service, success,
                                           latencyMs, qualityBps, txRef)
                                         (fire-and-forget)

                                      8. 200 OK
                                         X-PAYMENT-RESPONSE: base64({
                                           status: "verified",
                                           txRef: "0x..."
                                         })
                                         Body: { results: [...] }

                       ◀──────────────
```

## Composite Score Computation

The on-chain reputation score is computed deterministically from three components:

```
compositeScore = (reliability × 60 + quality × 25 + speed × 15) / 100

Where:
  reliability = successCount × 10000 / totalProbes    (0–10000 bps)
  quality     = avg(qualityBps) across all probes      (0–10000 bps)
  speed       = _speedScore(avgLatencyMs)              (0–10000 bps)
               ┌─────────────┬───────────┐
               │ Avg Latency │ Speed BPS │
               ├─────────────┼───────────┤
               │ < 300ms     │ 10000     │
               │ < 1000ms    │  7000     │
               │ < 3000ms    │  4000     │
               │ >= 3000ms   │  1000     │
               └─────────────┴───────────┘

Health check: compositeScore >= 5000 AND 3 of last 5 probes succeeded
```

## Data Flow: Probe Agent Lifecycle

```
┌─────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐
│  START   │────▶│  READ    │────▶│  PAY +   │────▶│  RECORD  │────▶│  SLEEP   │
│          │     │ SERVICES │     │  PROBE   │     │ ON-CHAIN │     │ 60s      │
└─────────┘     └──────────┘     └──────────┘     └──────────┘     └──────────┘
                     │                 │                 │                │
                     │                 │                 │                │
                     ▼                 ▼                 ▼                │
                getAllServices()   x402 EIP-3009    recordProbe()       │
                from contract     signed payment    tx on Kite L1       │
                                     │                                 │
                                     ▼                                 │
                              ┌──────────────┐                         │
                              │  PARALLEL     │◀────────────────────────┘
                              │  (Semaphore=3)│
                              │  per service  │
                              └──────────────┘
```

## Data Flow: Consumer Agent Pipeline

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Consumer Agent: "Assess the reliability of top AI coding assistants"        │
│                                                                             │
│ Step 0: query_registry ──x402──▶ Registry API ──▶ recommended services     │
│ Step 1: data_gathering ──x402──▶ DataExtract  ──▶ search results           │
│ Step 2: verification   ──x402──▶ FactCheck    ──▶ verified claims          │
│ Step 3: report_synthesis ──local──▶ LLM (optional) ──▶ final report        │
│                                                                             │
│ Total cost: ~0.016 KXUSD across 3 paid services                            │
│ All steps produce on-chain tx references for verification                   │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Dashboard Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│ Next.js 14 App Router (port 3099)                                  │
│                                                                     │
│  ┌─────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────┐ │
│  │ Live    │  │ Registry │  │ Traces   │  │ Proof    │  │ Run  │ │
│  │ Network │  │          │  │          │  │ (audit)  │  │ Agent│ │
│  │         │  │          │  │          │  │          │  │      │ │
│  │ Probe   │  │ Service  │  │ Economic │  │ On-chain │  │ Task │ │
│  │ Feed    │  │ table +  │  │ timeline │  │ probe    │  │ exec │ │
│  │ +Health │  │ detail   │  │ + steps  │  │ log +    │  │ +    │ │
│  │ +Stats  │  │          │  │          │  │ verify   │  │ result│ │
│  └────┬────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──┬───┘ │
│       │            │             │              │            │      │
│  ┌────▼────────────▼─────────────▼──────────────▼────────────▼───┐ │
│  │                  Data Layer                                    │ │
│  │  contractReader.ts  — REST polling (30s stale)                │ │
│  │  probeFeed.ts       — SSE event stream                        │ │
│  │  agentApi.ts        — Consumer agent REST + mock data         │ │
│  │  On-chain hooks     — ethers v6 direct RPC (12s block poll)   │ │
│  └───────────────────────────────────────────────────────────────┘ │
│                                                                     │
│  Shared Components: StatusDot, ScoreBar, HashBadge, MetricCard     │
│  Design: 5-layer dark theme (#0B0B0D→#1E1E28), teal/cyan accent   │
└─────────────────────────────────────────────────────────────────────┘
```
