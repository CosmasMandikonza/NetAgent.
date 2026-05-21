// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * @title NetAgentReputation
 * @notice On-chain reputation oracle for the NetAgent autonomous service quality network.
 *         Manages service registration, probe recording, and composite reputation scoring
 *         on the Kite AI blockchain (chainId 2368).
 *
 * Composite score is weighted as:
 *   - Reliability: 60%  (successCount * 10000 / totalProbes)
 *   - Quality:    25%  (avg qualityBps)
 *   - Speed:      15%  (latency-based: <300ms→10000, <1s→7000, <3s→4000, else→1000)
 *
 * Probe history uses a ring buffer capped at 100 entries per service.
 */
contract NetAgentReputation {
    // ─── Structs ────────────────────────────────────────────────────────────

    struct ServiceRecord {
        string name;
        string endpoint;
        string category;
        address wallet;
        bool active;
        uint256 registeredAt;
    }

    struct ProbeResult {
        bool success;
        uint256 latencyMs;
        uint256 qualityBps;
        uint256 timestamp;
        address probe;
        bytes32 txRef;
    }

    struct ServiceStats {
        uint256 totalProbes;
        uint256 successCount;
        uint256 totalLatencyMs;
        uint256 totalQualityBps;
        uint256 lastProbeTime;
        uint256 registeredAt;
    }

    // ─── State ──────────────────────────────────────────────────────────────

    address public owner;

    mapping(address => ServiceRecord) public serviceRecords;
    mapping(address => ServiceStats) public serviceStats;
    mapping(address => ProbeResult[]) private probeHistory;
    mapping(address => uint256) private probeHistoryHead;
    mapping(address => bool) public authorizedProbes;

    address[] public serviceList;

    // ─── Constants ──────────────────────────────────────────────────────────

    uint256 public constant PROBE_HISTORY_CAP = 100;
    uint256 public constant BPS_SCALE = 10000; // basis-point scale

    // ─── Events ─────────────────────────────────────────────────────────────

    event ServiceRegistered(
        address indexed service,
        string name,
        string endpoint,
        string category
    );

    event ProbeRecorded(
        address indexed service,
        address indexed probe,
        bool success,
        uint256 latencyMs,
        uint256 qualityBps,
        bytes32 txRef,
        uint256 timestamp
    );

    event ServiceStatusChanged(address indexed service, bool active);

    // ─── Custom Errors ──────────────────────────────────────────────────────

    error NotOwner();
    error NotAuthorizedProbe();
    error ServiceNotRegistered();
    error ServiceAlreadyRegistered();
    error EmptyName();
    error EmptyEndpoint();
    error ZeroAddress();

    // ─── Modifiers ──────────────────────────────────────────────────────────

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProbe() {
        if (!authorizedProbes[msg.sender]) revert NotAuthorizedProbe();
        _;
    }

    // ─── Constructor ────────────────────────────────────────────────────────

    constructor() {
        owner = msg.sender;
    }

    // ─── Admin: Service Management ──────────────────────────────────────────

    /**
     * @notice Register a new service. Only the contract owner may call.
     * @param service  The on-chain address identifying the service
     * @param name     Human-readable service name
     * @param endpoint URL where the service is reachable
     * @param category Service category (e.g. "data", "ai", "oracle")
     * @param wallet   Wallet address that receives x402 payments for this service
     */
    function registerService(
        address service,
        string calldata name,
        string calldata endpoint,
        string calldata category,
        address wallet
    ) external onlyOwner {
        if (service == address(0)) revert ZeroAddress();
        if (bytes(name).length == 0) revert EmptyName();
        if (bytes(endpoint).length == 0) revert EmptyEndpoint();
        if (serviceRecords[service].active) revert ServiceAlreadyRegistered();

        serviceRecords[service] = ServiceRecord({
            name: name,
            endpoint: endpoint,
            category: category,
            wallet: wallet,
            active: true,
            registeredAt: block.timestamp
        });

        serviceStats[service].registeredAt = block.timestamp;

        serviceList.push(service);

        emit ServiceRegistered(service, name, endpoint, category);
    }

    /**
     * @notice Deactivate a registered service. It will be excluded from getAllServices.
     * @param service The service address to deregister
     */
    function deregisterService(address service) external onlyOwner {
        if (!serviceRecords[service].active) revert ServiceNotRegistered();

        serviceRecords[service].active = false;

        emit ServiceStatusChanged(service, false);
    }

    // ─── Admin: Probe Authorization ─────────────────────────────────────────

    /**
     * @notice Authorize an address to submit probe results.
     * @param probe The address to authorize
     */
    function authorizeProbe(address probe) external onlyOwner {
        authorizedProbes[probe] = true;
    }

    /**
     * @notice Revoke probe submission privileges.
     * @param probe The address to revoke
     */
    function revokeProbe(address probe) external onlyOwner {
        authorizedProbes[probe] = false;
    }

    // ─── Probe Submission ───────────────────────────────────────────────────

    /**
     * @notice Record a probe result for a service. Only authorized probes may call.
     *         Maintains a ring buffer of the last 100 probes per service.
     * @param service    The service address that was probed
     * @param success    Whether the probe succeeded
     * @param latencyMs  Round-trip latency in milliseconds
     * @param qualityBps Quality score in basis points (0-10000)
     * @param txRef      Reference hash (e.g. x402 payment tx hash)
     */
    function recordProbe(
        address service,
        bool success,
        uint256 latencyMs,
        uint256 qualityBps,
        bytes32 txRef
    ) external onlyProbe {
        if (!serviceRecords[service].active) revert ServiceNotRegistered();

        // Update aggregate stats
        ServiceStats storage stats = serviceStats[service];
        stats.totalProbes += 1;
        if (success) {
            stats.successCount += 1;
        }
        stats.totalLatencyMs += latencyMs;
        stats.totalQualityBps += qualityBps;
        stats.lastProbeTime = block.timestamp;

        // Ring-buffer append: overwrite oldest entry when cap is reached
        ProbeResult memory result = ProbeResult({
            success: success,
            latencyMs: latencyMs,
            qualityBps: qualityBps,
            timestamp: block.timestamp,
            probe: msg.sender,
            txRef: txRef
        });

        ProbeResult[] storage history = probeHistory[service];
        if (history.length < PROBE_HISTORY_CAP) {
            history.push(result);
        } else {
            uint256 headIndex = probeHistoryHead[service];
            history[headIndex] = result;
            probeHistoryHead[service] = (headIndex + 1) % PROBE_HISTORY_CAP;
        }

        emit ProbeRecorded(
            service,
            msg.sender,
            success,
            latencyMs,
            qualityBps,
            txRef,
            block.timestamp
        );
    }

    // ─── View: Composite Score ──────────────────────────────────────────────

    /**
     * @notice Compute the composite reputation score for a service.
     *         Weighted: reliability 60%, quality 25%, speed 15%.
     *         Returns 0 for services with zero probes.
     * @param service The service address
     * @return Score in basis points (0-10000)
     */
    function getCompositeScore(address service) external view returns (uint256) {
        ServiceStats storage stats = serviceStats[service];
        if (stats.totalProbes == 0) {
            return 0;
        }

        uint256 reliability = getReliability(service);
        uint256 quality = getAvgQuality(service);
        uint256 speed = _speedScore(stats.totalLatencyMs / stats.totalProbes);

        // Weighted sum: 60% reliability + 25% quality + 15% speed
        // All components are already in 0-10000 bps scale.
        // Weights sum to 100, so dividing by 100 preserves the bps scale.
        return ((reliability * 60) + (quality * 25) + (speed * 15)) / 100;
    }

    /**
     * @notice Reliability score: success rate as basis points.
     * @param service The service address
     * @return Reliability in bps (0-10000)
     */
    function getReliability(address service) public view returns (uint256) {
        ServiceStats storage stats = serviceStats[service];
        if (stats.totalProbes == 0) {
            return 0;
        }
        return (stats.successCount * BPS_SCALE) / stats.totalProbes;
    }

    /**
     * @notice Average latency across all probes for a service.
     * @param service The service address
     * @return Average latency in milliseconds
     */
    function getAvgLatency(address service) public view returns (uint256) {
        ServiceStats storage stats = serviceStats[service];
        if (stats.totalProbes == 0) {
            return 0;
        }
        return stats.totalLatencyMs / stats.totalProbes;
    }

    /**
     * @notice Average quality score across all probes for a service.
     * @param service The service address
     * @return Average quality in basis points (0-10000)
     */
    function getAvgQuality(address service) public view returns (uint256) {
        ServiceStats storage stats = serviceStats[service];
        if (stats.totalProbes == 0) {
            return 0;
        }
        return stats.totalQualityBps / stats.totalProbes;
    }

    /**
     * @notice Retrieve the last N probe results for a service.
     *         Returns results in reverse chronological order (newest first).
     * @param service The service address
     * @param limit   Maximum number of results to return
     * @return Array of ProbeResult structs
     */
    function getProbeHistory(
        address service,
        uint256 limit
    ) external view returns (ProbeResult[] memory) {
        ProbeResult[] storage history = probeHistory[service];
        uint256 len = history.length;
        if (len == 0) {
            return new ProbeResult[](0);
        }

        uint256 count = limit < len ? limit : len;
        ProbeResult[] memory results = new ProbeResult[](count);

        // Read in reverse chronological order from the ring buffer
        uint256 head = probeHistoryHead[service];
        for (uint256 i = 0; i < count; i++) {
            // For a full ring buffer, head points to the oldest entry.
            // newest = (head + len - 1 - i) % len
            uint256 idx;
            if (len >= PROBE_HISTORY_CAP) {
                idx = (head + PROBE_HISTORY_CAP - 1 - i) % PROBE_HISTORY_CAP;
            } else {
                idx = len - 1 - i;
            }
            results[i] = history[idx];
        }

        return results;
    }

    /**
     * @notice Get all currently active service addresses.
     * @return Array of active service addresses
     */
    function getAllServices() external view returns (address[] memory) {
        uint256 activeCount = 0;
        uint256 totalServices = serviceList.length;

        // First pass: count active services
        for (uint256 i = 0; i < totalServices; i++) {
            if (serviceRecords[serviceList[i]].active) {
                activeCount++;
            }
        }

        // Second pass: populate result array
        address[] memory active = new address[](activeCount);
        uint256 j = 0;
        for (uint256 i = 0; i < totalServices; i++) {
            if (serviceRecords[serviceList[i]].active) {
                active[j] = serviceList[i];
                j++;
            }
        }

        return active;
    }

    /**
     * @notice Get full service information: record, stats, and composite score.
     * @param service The service address
     * @return record  The ServiceRecord struct
     * @return stats   The ServiceStats struct
     * @return score   The composite reputation score (0-10000 bps)
     */
    function getServiceFull(
        address service
    )
        external
        view
        returns (
            ServiceRecord memory record,
            ServiceStats memory stats,
            uint256 score
        )
    {
        record = serviceRecords[service];
        stats = serviceStats[service];
        score = this.getCompositeScore(service);
    }

    /**
     * @notice Check whether a service is currently healthy.
     *         A service is healthy if:
     *         1. Its composite score is >= 5000 bps (50%)
     *         2. At least 3 of its last 5 probes were successful
     *         Returns false if fewer than 5 probes exist or the service has zero probes.
     * @param service The service address
     * @return True if the service is healthy
     */
    function isHealthy(address service) external view returns (bool) {
        ServiceStats storage stats = serviceStats[service];
        if (stats.totalProbes == 0) {
            return false;
        }

        // Check composite score threshold
        uint256 score = this.getCompositeScore(service);
        if (score < 5000) {
            return false;
        }

        // Check last 5 probes for at least 3 successes
        ProbeResult[] storage history = probeHistory[service];
        uint256 len = history.length;
        if (len < 5) {
            return false;
        }

        uint256 successes = 0;
        uint256 head = probeHistoryHead[service];

        // Read the 5 most recent entries from the ring buffer
        for (uint256 i = 0; i < 5; i++) {
            uint256 idx;
            if (len >= PROBE_HISTORY_CAP) {
                idx = (head + PROBE_HISTORY_CAP - 1 - i) % PROBE_HISTORY_CAP;
            } else {
                idx = len - 1 - i;
            }
            if (history[idx].success) {
                successes++;
            }
        }

        return successes >= 3;
    }

    // ─── Internal Helpers ───────────────────────────────────────────────────

    /**
     * @dev Convert an average latency (ms) into a speed score (bps).
     *      <300ms → 10000, <1000ms → 7000, <3000ms → 4000, else → 1000
     */
    function _speedScore(uint256 avgLatencyMs) internal pure returns (uint256) {
        if (avgLatencyMs < 300) {
            return 10000;
        } else if (avgLatencyMs < 1000) {
            return 7000;
        } else if (avgLatencyMs < 3000) {
            return 4000;
        } else {
            return 1000;
        }
    }
}
