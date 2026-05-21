# NetAgent — API Reference

All services expose REST APIs. Paid endpoints use the x402 protocol with EIP-3009 `transferWithAuthorization` on KXUSD.

**Base convention:** All services return JSON. Errors include `error`, `timestamp`, and `service` fields.

---

## DataExtract Service (Port 3001)

Web data extraction powered by DuckDuckGo Instant Answers + Brave Search fallback.

### `GET /health`

Free health check endpoint.

**Response:**
```json
{
  "status": "ok",
  "service": "data-extract",
  "version": "1.0.0",
  "wallet": "0x...",
  "uptime": 12345.67,
  "timestamp": "2025-01-15T12:00:00.000Z"
}
```

### `GET /.well-known/kite-payment.json`

Kite payment discovery endpoint (free).

**Response:**
```json
{
  "network": "kite-testnet",
  "paymentScheme": "gokite-aa",
  "asset": "0x1b7425d288ea676FCBc65c29711fccF0B6D5c293",
  "merchantWallet": "0x..."
}
```

### `GET /api/extract?q=<query>`

**x402 Paid** — 0.01 KXUSD (10000000000000000 wei)

Extract structured data for a search query. Returns results from DuckDuckGo and Brave Search with TF relevance scoring.

**Query Parameters:**

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `q` | string | Yes | — | Search query (max 500 chars) |
| `maxResults` | number | No | 5 | Max results to return (1-20) |

**x402 Payment Flow:**

1. First request (no `X-PAYMENT` header) → `402 Payment Required`:
```json
{
  "x402Version": 1,
  "accepts": [{
    "scheme": "gokite-aa",
    "network": "kite-testnet",
    "maxAmountRequired": "10000000000000000",
    "resource": "http://localhost:3001/api/extract?q=...",
    "payTo": "0x...",
    "asset": "0x1b7425d288ea676FCBc65c29711fccF0B6D5c293"
  }]
}
```

2. Second request with `X-PAYMENT` header → `200 OK`:
```json
{
  "query": "best AI coding assistants 2025",
  "results": [
    {
      "title": "GitHub Copilot Leads with 87% Adoption",
      "url": "https://...",
      "snippet": "Enterprise teams report significant productivity gains...",
      "source": "duckduckgo",
      "relevanceScore": 0.92
    }
  ],
  "totalResults": 5,
  "latencyMs": 1284,
  "qualityBps": 8500
}
```

**Response Headers:**
- `X-PAYMENT-RESPONSE`: Base64-encoded payment receipt
- `X-SERVICE`: `NetAgent/DataExtract`
- `X-TX-REF`: Payment transaction reference hash

**Error Responses:**

| Status | Condition |
|--------|-----------|
| 400 | Missing or empty `q` parameter |
| 402 | Payment required (no valid `X-PAYMENT` header) |
| 503 | Upstream search rate limit (includes `Retry-After: 60`) |
| 500 | Internal server error |

---

## FactCheck Service (Port 3002)

Claim verification using DuckDuckGo evidence search + optional Claude AI analysis.

### `GET /health`

Free health check. Same format as DataExtract.

### `GET /.well-known/kite-payment.json`

Kite payment discovery (free). Same format as DataExtract.

### `POST /api/factcheck`

**x402 Paid** — 0.005 KXUSD (5000000000000000 wei)

Verify a claim against web evidence. Uses DuckDuckGo for evidence search and optionally Claude for analysis. Falls back to heuristic verification if Claude is unavailable.

**Request Body:**
```json
{
  "claim": "GitHub Copilot has 87% market adoption among AI coding tools",
  "evidenceCount": 3
}
```

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `claim` | string | Yes | — | The claim to verify (max 1000 chars) |
| `evidenceCount` | number | No | 3 | Number of evidence sources to gather |

**Response (200 OK):**
```json
{
  "claim": "GitHub Copilot has 87% market adoption among AI coding tools",
  "verdict": "SUPPORTED",
  "confidence": 0.84,
  "evidence": [
    {
      "source": "DuckDuckGo",
      "title": "AI Coding Tools Market Report 2025",
      "url": "https://...",
      "snippet": "GitHub Copilot maintains dominant position with 87% adoption...",
      "supportsClaim": true
    }
  ],
  "latencyMs": 3421,
  "qualityBps": 7200
}
```

**Verdict Values:**

| Verdict | Meaning |
|---------|---------|
| `SUPPORTED` | Evidence supports the claim (3+ matching sources) |
| `DISPUTED` | Evidence contradicts the claim |
| `UNVERIFIABLE` | Insufficient evidence to determine |

**Verification Methods:**

| Method | When Used | Description |
|--------|-----------|-------------|
| Claude AI | `ANTHROPIC_API_KEY` set | Full AI analysis with structured prompt |
| Heuristic | Claude unavailable/timeout | 3+ matching → SUPPORTED, contradicting → DISPUTED |

---

## Registry API (Port 3003)

On-chain service quality data with mixed free/paid endpoints. Serves as the data backbone for the dashboard.

### `GET /health`

Free health check.

### `GET /api/services`

**Free** — List all registered services with current reputation scores.

**Response:**
```json
{
  "services": [
    {
      "address": "0x...",
      "name": "DataExtract",
      "endpoint": "http://localhost:3001",
      "category": "data",
      "wallet": "0x...",
      "active": true,
      "isHealthy": true,
      "compositeScore": 8500,
      "reliability": 9200,
      "quality": 7800,
      "speed": 7000,
      "totalProbes": 247,
      "successCount": 228,
      "avgLatency": 892,
      "avgQuality": 7800,
      "lastProbeTime": 1705312800,
      "registeredAt": 1705226400
    }
  ],
  "lastUpdated": "2025-01-15T12:00:00.000Z",
  "totalServices": 3,
  "healthyServices": 3
}
```

### `GET /api/stats`

**Free** — Aggregate network statistics.

**Response:**
```json
{
  "totalServices": 3,
  "totalProbes": 741,
  "healthyServices": 3,
  "avgNetworkReliability": 91.2,
  "avgNetworkLatency": 1234,
  "lastUpdated": "2025-01-15T12:00:00.000Z"
}
```

### `GET /api/services/:address`

**Free** — Single service detail with recent probe history.

**Response:**
```json
{
  "service": { /* same as services[] entry above */ },
  "history": [
    {
      "success": true,
      "latencyMs": 892,
      "qualityBps": 8500,
      "timestamp": 1705312800,
      "probe": "0x...",
      "txRef": "0x..."
    }
  ],
  "lastUpdated": "2025-01-15T12:00:00.000Z"
}
```

### `GET /api/recommend?budget=<wei>&category=<cat>`

**x402 Paid** — 0.001 KXUSD (1000000000000000 wei)

Budget-aware service recommendation. Returns services ranked by composite score, filtered by budget and optional category.

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `budget` | string | No | Max price per call in wei |
| `category` | string | No | Filter by category (e.g. "data", "verification") |

**Response:**
```json
{
  "recommendations": [
    {
      "address": "0x...",
      "name": "DataExtract",
      "score": 8500,
      "endpoint": "http://localhost:3001",
      "pricePerCall": "10000000000000000"
    }
  ],
  "budget": "100000000000000000",
  "category": null
}
```

### `GET /api/report/:address`

**x402 Paid** — 0.002 KXUSD (2000000000000000 wei)

Full service quality report with trend analysis and probe history.

**Response:**
```json
{
  "service": { /* full service data */ },
  "report": {
    "overallScore": 8500,
    "reliabilityTrend": "stable",
    "recentSuccessRate": 0.92,
    "avgLatencyMs": 892,
    "qualityTrend": "improving",
    "recommendation": "Service is reliable and performing well"
  },
  "history": [ /* last 20 probes */ ]
}
```

### `GET /api/probe-feed`

**Free** — Server-Sent Events (SSE) stream of real-time probe results.

**Event Format:**
```
data: {"serviceName":"DataExtract","serviceAddress":"0x...","success":true,"latencyMs":892,"qualityBps":8500,"txRef":"0x...","txHash":null,"blockNumber":null,"timestamp":1705312800}
```

**Connection Events:**
```
data: {"type":"connected","timestamp":1705312800}
```

The dashboard connects to this endpoint to power the live probe feed. Reconnection uses exponential backoff (1s → 30s max).

---

## Consumer Agent (Port 3004)

Task orchestration service that demonstrates the full agent loop: registry → extract → verify → report.

### `GET /health`

Free health check.

### `POST /api/run`

**Free** — Submit a task for the agent to execute.

**Request Body:**
```json
{
  "task": "Assess the reliability of top AI coding assistants in 2025",
  "budget_usdc": 0.05
}
```

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `task` | string | Yes | — | Natural language task description |
| `budget_usdc` | number | No | 0.05 | Budget in KXUSD for the pipeline |

**Response (200 OK):**
```json
{
  "success": true,
  "task": "Assess the reliability of top AI coding assistants in 2025",
  "report": "RESEARCH REPORT: Reliability of Top AI Coding Assistants (2025)\n\n...",
  "economic_trace": [
    {
      "step_num": 0,
      "action": "query_registry",
      "service_name": "RegistryAPI",
      "service_address": "0x3A7d...9c1F",
      "amount_spent_wei": 1000000000000000,
      "tx_ref": "0xab12...",
      "input_summary": "task: Assess the reliability of top AI coding assistants",
      "output_summary": "Got 3 recommendations",
      "latency_ms": 142,
      "timestamp": 1705312800
    },
    {
      "step_num": 1,
      "action": "data_gathering",
      "service_name": "DataExtract",
      "service_address": "0x5B8e...2d4A",
      "amount_spent_wei": 10000000000000000,
      "tx_ref": "0xbc23...",
      "input_summary": "query: Assess the reliability of top AI coding assistants",
      "output_summary": "Got 5 results, top: GitHub Copilot leads with 87% adoption",
      "latency_ms": 1284,
      "timestamp": 1705312800
    },
    {
      "step_num": 2,
      "action": "verification",
      "service_name": "FactCheck",
      "service_address": "0x7C9f...6e8B",
      "amount_spent_wei": 5000000000000000,
      "tx_ref": "0xcd34...",
      "input_summary": "claims: GitHub Copilot 87%; Cursor 92%; Claude Code excels",
      "output_summary": "3/3 claims supported",
      "latency_ms": 3421,
      "timestamp": 1705312800
    }
  ],
  "total_spent_wei": 16000000000000000,
  "total_spent_usdc": 0.016,
  "services_used": ["RegistryAPI", "DataExtract", "FactCheck"],
  "kite_tx_hashes": ["0xab12...", "0xbc23...", "0xcd34..."],
  "session_id": "session-abc123",
  "completed_at": "2025-01-15T12:05:00.000Z",
  "error": null,
  "anthropic_used": true
}
```

### `GET /api/run/:session_id/status`

**Free** — Poll job status for long-running tasks.

**Response:**
```json
{
  "session_id": "session-abc123",
  "status": "running",
  "progress": "Gathering data from DataExtract...",
  "result": null
}
```

| Status | Meaning |
|--------|---------|
| `running` | Task is being executed |
| `completed` | Task finished successfully |
| `error` | Task failed |
| `timeout` | Task exceeded time limit |

---

## x402 Payment Example (EIP-3009)

Complete example of how to make an x402-paid request:

```typescript
import { Wallet } from "ethers";
import axios from "axios";

const KXUSD_ADDRESS = "0x1b7425d288ea676FCBc65c29711fccF0B6D5c293";
const SERVICE_URL = "http://localhost:3001";
const PRIVATE_KEY = "0x_your_private_key";
const AMOUNT = BigInt("10000000000000000"); // 0.01 KXUSD

async function paidRequest() {
  const wallet = new Wallet(PRIVATE_KEY);
  const resource = `${SERVICE_URL}/api/extract?q=AI+tools`;

  // Step 1: Initial request → get 402 payment parameters
  let response = await axios.get(resource);
  // This returns 402 with payment details

  // Step 2: Sign EIP-3009 transferWithAuthorization
  const domain = {
    name: "KXUSD",
    version: "1",
    chainId: 2368,
    verifyingContract: KXUSD_ADDRESS,
  };

  const types = {
    TransferWithAuthorization: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
    ],
  };

  const now = Math.floor(Date.now() / 1000);
  const nonce = crypto.getRandomValues(new Uint8Array(32));

  const sig = await wallet.signTypedData(domain, types, {
    from: wallet.address,
    to: response.data.accepts[0].payTo,
    value: AMOUNT.toString(),
    validAfter: 0,
    validBefore: now + 300, // 5 min window
    nonce: "0x" + Buffer.from(nonce).toString("hex"),
  });

  // Step 3: Re-send with X-PAYMENT header
  const paymentPayload = Buffer.from(
    JSON.stringify({
      x402Version: 1,
      scheme: "gokite-aa",
      network: "kite-testnet",
      payload: {
        signature: sig,
        transferWithAuthorization: {
          from: wallet.address,
          to: response.data.accepts[0].payTo,
          value: AMOUNT.toString(),
          validAfter: 0,
          validBefore: now + 300,
          nonce: "0x" + Buffer.from(nonce).toString("hex"),
        },
      },
    })
  ).toString("base64");

  response = await axios.get(resource, {
    headers: { "X-PAYMENT": paymentPayload },
  });

  // Step 4: Receive data + payment receipt
  console.log(response.data); // { query, results, ... }
  console.log(response.headers["x-payment-response"]); // Base64 receipt
  console.log(response.headers["x-tx-ref"]); // Tx reference hash
}
```

---

## Error Handling

All services follow a consistent error response format:

```json
{
  "error": "Description of what went wrong",
  "timestamp": "2025-01-15T12:00:00.000Z",
  "service": "data-extract"
}
```

| Status Code | Meaning |
|-------------|---------|
| 200 | Success (data in response body) |
| 400 | Bad request (missing/invalid parameters) |
| 402 | Payment required (x402 protocol) |
| 404 | Endpoint not found |
| 429 | Rate limit exceeded |
| 500 | Internal server error |
| 503 | Service temporarily unavailable (upstream failure) |

## Rate Limiting

All services enforce rate limiting: 100 requests per 15 minutes per IP. Rate limit headers are included in responses:

- `RateLimit-Limit`: Maximum requests allowed
- `RateLimit-Remaining`: Requests remaining in current window
- `RateLimit-Reset`: Seconds until rate limit window resets
