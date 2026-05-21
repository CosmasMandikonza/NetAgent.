# NetAgent — Smart Contracts

## NetAgentReputation

The single on-chain contract that powers the entire NetAgent reputation system. Deployed on Kite AI Testnet (chain ID 2368).

**Solidity Version:** 0.8.24
**License:** MIT

### Deployment

```bash
cd packages/contracts
npm install
npx hardhat compile
npx hardhat test                    # 49 tests passing
npx hardhat run scripts/deploy.ts --network kite-testnet
```

The deploy script automatically:
1. Deploys `NetAgentReputation`
2. Authorizes the probe agent address via `authorizeProbe()`
3. Registers 3 services via `registerService()`:
   - DataExtract (0.01 KXUSD, category: "data")
   - FactCheck (0.005 KXUSD, category: "verification")
   - RegistryAPI (0.001 KXUSD, category: "registry")

### Structs

#### ServiceRecord
```solidity
struct ServiceRecord {
    string name;         // Human-readable service name
    string endpoint;     // URL where service is reachable
    string category;     // Service category (e.g. "data", "ai", "oracle")
    address wallet;      // Wallet that receives x402 payments
    bool active;         // Whether service is currently active
    uint256 registeredAt; // Registration timestamp
}
```

#### ProbeResult
```solidity
struct ProbeResult {
    bool success;        // Whether the probe succeeded
    uint256 latencyMs;   // Round-trip latency in milliseconds
    uint256 qualityBps;  // Quality score in basis points (0-10000)
    uint256 timestamp;   // Block timestamp when recorded
    address probe;       // Address of the probe agent that submitted
    bytes32 txRef;       // Reference hash (x402 payment tx hash)
}
```

#### ServiceStats
```solidity
struct ServiceStats {
    uint256 totalProbes;     // Total number of probes recorded
    uint256 successCount;    // Number of successful probes
    uint256 totalLatencyMs;  // Sum of all probe latencies
    uint256 totalQualityBps; // Sum of all quality scores
    uint256 lastProbeTime;   // Timestamp of most recent probe
    uint256 registeredAt;    // Registration timestamp
}
```

### State Variables

| Variable | Type | Visibility | Description |
|----------|------|-----------|-------------|
| `owner` | `address` | public | Contract owner (deployer) |
| `serviceRecords` | `mapping(address → ServiceRecord)` | public | Service metadata by address |
| `serviceStats` | `mapping(address → ServiceStats)` | public | Aggregate stats by address |
| `probeHistory` | `mapping(address → ProbeResult[])` | private | Ring buffer of last 100 probes |
| `probeHistoryHead` | `mapping(address → uint256)` | private | Ring buffer head pointer |
| `authorizedProbes` | `mapping(address → bool)` | public | Authorized probe addresses |
| `serviceList` | `address[]` | public | All registered service addresses |

### Constants

| Constant | Value | Description |
|----------|-------|-------------|
| `PROBE_HISTORY_CAP` | 100 | Max probe results stored per service |
| `BPS_SCALE` | 10000 | Basis-point scale (0-10000 = 0%-100%) |

### Events

#### ProbeRecorded
Emitted every time a probe result is recorded on-chain.
```solidity
event ProbeRecorded(
    address indexed service,    // Service that was probed
    address indexed probe,      // Probe agent that performed the test
    bool success,               // Whether the probe succeeded
    uint256 latencyMs,          // Round-trip latency in ms
    uint256 qualityBps,         // Quality score (0-10000 bps)
    bytes32 txRef,              // Payment transaction reference
    uint256 timestamp           // Block timestamp
);
```

#### ServiceRegistered
```solidity
event ServiceRegistered(
    address indexed service,    // Service address
    string name,                // Service name
    string endpoint,            // Service URL
    string category             // Service category
);
```

#### ServiceStatusChanged
```solidity
event ServiceStatusChanged(
    address indexed service,    // Service address
    bool active                 // New active status
);
```

### Custom Errors

| Error | Condition |
|-------|-----------|
| `NotOwner()` | Caller is not the contract owner |
| `NotAuthorizedProbe()` | Caller is not an authorized probe |
| `ServiceNotRegistered()` | Service address is not registered or inactive |
| `ServiceAlreadyRegistered()` | Service address is already registered |
| `EmptyName()` | Service name is empty string |
| `EmptyEndpoint()` | Service endpoint is empty string |
| `ZeroAddress()` | Service address is zero address |

### Write Functions

#### registerService
```solidity
function registerService(
    address service,
    string calldata name,
    string calldata endpoint,
    string calldata category,
    address wallet
) external onlyOwner
```
Register a new service. Only callable by the contract owner. Emits `ServiceRegistered`.

#### deregisterService
```solidity
function deregisterService(address service) external onlyOwner
```
Deactivate a registered service. Emits `ServiceStatusChanged(service, false)`.

#### authorizeProbe
```solidity
function authorizeProbe(address probe) external onlyOwner
```
Authorize an address to submit probe results via `recordProbe()`.

#### revokeProbe
```solidity
function revokeProbe(address probe) external onlyOwner
```
Revoke probe submission privileges.

#### recordProbe
```solidity
function recordProbe(
    address service,
    bool success,
    uint256 latencyMs,
    uint256 qualityBps,
    bytes32 txRef
) external onlyProbe
```
Record a probe result. Only callable by authorized probes. Updates aggregate stats and ring buffer. Emits `ProbeRecorded`.

### View Functions

#### getCompositeScore
```solidity
function getCompositeScore(address service) external view returns (uint256)
```
Returns the composite reputation score (0-10000 bps). Formula:
```
score = (reliability × 60 + quality × 25 + speed × 15) / 100
```

#### getReliability
```solidity
function getReliability(address service) public view returns (uint256)
```
Returns reliability as basis points: `successCount × 10000 / totalProbes`.

#### getAvgLatency
```solidity
function getAvgLatency(address service) public view returns (uint256)
```
Returns average latency in milliseconds across all probes.

#### getAvgQuality
```solidity
function getAvgQuality(address service) public view returns (uint256)
```
Returns average quality score in basis points (0-10000).

#### getProbeHistory
```solidity
function getProbeHistory(
    address service,
    uint256 limit
) external view returns (ProbeResult[] memory)
```
Returns the last `limit` probe results in reverse chronological order (newest first). Reads from the ring buffer.

#### getAllServices
```solidity
function getAllServices() external view returns (address[] memory)
```
Returns all currently active service addresses.

#### getServiceFull
```solidity
function getServiceFull(address service) external view returns (
    ServiceRecord memory record,
    ServiceStats memory stats,
    uint256 score
)
```
Returns the full service information: record, stats, and composite score in a single call.

#### isHealthy
```solidity
function isHealthy(address service) external view returns (bool)
```
Returns true if:
1. `compositeScore >= 5000` (50%+)
2. At least 3 of the last 5 probes were successful
3. At least 5 probes exist

### Speed Score Table

| Average Latency | Speed Score (bps) |
|----------------|-------------------|
| < 300ms | 10000 |
| < 1000ms | 7000 |
| < 3000ms | 4000 |
| >= 3000ms | 1000 |

### ABI (Minimal)

```json
[
  "event ProbeRecorded(address indexed service, address indexed probe, bool success, uint256 latencyMs, uint256 qualityBps, bytes32 txRef, uint256 timestamp)",
  "event ServiceRegistered(address indexed service, string name, string endpoint, string category)",
  "event ServiceStatusChanged(address indexed service, bool active)",
  "function owner() view returns (address)",
  "function authorizedProbes(address) view returns (bool)",
  "function registerService(address, string, string, string, address)",
  "function deregisterService(address)",
  "function authorizeProbe(address)",
  "function revokeProbe(address)",
  "function recordProbe(address, bool, uint256, uint256, bytes32)",
  "function getCompositeScore(address) view returns (uint256)",
  "function getReliability(address) view returns (uint256)",
  "function getAvgLatency(address) view returns (uint256)",
  "function getAvgQuality(address) view returns (uint256)",
  "function getProbeHistory(address, uint256) view returns (tuple[])",
  "function getAllServices() view returns (address[])",
  "function getServiceFull(address) view returns (tuple, tuple, uint256)",
  "function isHealthy(address) view returns (bool)",
  "function PROBE_HISTORY_CAP() view returns (uint256)",
  "function BPS_SCALE() view returns (uint256)"
]
```

Full ABI available at `packages/registry-api/abi/NetAgentReputation.json`.
