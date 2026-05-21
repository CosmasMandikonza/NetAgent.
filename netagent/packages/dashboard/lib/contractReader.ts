"use client";

import axios from "axios";
import {
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ethers } from "ethers";

// ─── Types ──────────────────────────────────────────────────────

export interface ServiceScore {
  address: string;
  name: string;
  endpoint: string;
  category: string;
  wallet: string;
  active: boolean;
  isHealthy: boolean;
  compositeScore: number;
  reliability: number;
  quality: number;
  speed: number;
  totalProbes: number;
  successCount: number;
  avgLatency: number;
  avgQuality: number;
  lastProbeTime: number;
  registeredAt: number;
}

export interface ProbeResult {
  success: boolean;
  latencyMs: number;
  qualityBps: number;
  timestamp: number;
  probe: string;
  txRef: string;
}

export interface ServiceDetail {
  service: ServiceScore;
  history: ProbeResult[];
  lastUpdated: string;
}

export interface NetworkStats {
  totalServices: number;
  totalProbes: number;
  healthyServices: number;
  avgNetworkReliability: number;
  avgNetworkLatency: number;
  lastUpdated: string;
}

export interface ServicesResponse {
  services: ServiceScore[];
  lastUpdated: string;
  totalServices: number;
  healthyServices: number;
}

// ─── On-Chain Types ─────────────────────────────────────────────

export interface OnChainProbeEvent {
  txHash: string;
  service: string;
  probe: string;
  success: boolean;
  latencyMs: number;
  qualityBps: number;
  txRef: string;
  timestamp: number;
  blockNumber: number;
}

export interface ContractInfo {
  address: string;
  owner: string;
  authorizedProbes: string[];
  totalEvents: number;
  deployedBlock: number | null;
  probeHistoryCap: number;
}

export interface VerificationResult {
  valid: boolean;
  message: string;
  service?: string;
  probe?: string;
  success?: boolean;
  latencyMs?: number;
  qualityBps?: number;
  blockNumber?: number;
  timestamp?: number;
}

// ─── Configuration ──────────────────────────────────────────────

const REGISTRY_URL =
  typeof window !== "undefined"
    ? process.env.NEXT_PUBLIC_REGISTRY_URL || "http://localhost:3003"
    : "http://localhost:3003";

const KITE_EXPLORER_URL =
  process.env.NEXT_PUBLIC_KITE_EXPLORER_URL ||
  "https://testnet.kitescan.ai";

const KITE_RPC_URL = "https://rpc-testnet.gokite.ai";
const KITE_CHAIN_ID = 2368;
const CONTRACT_ADDRESS =
  process.env.NEXT_PUBLIC_REPUTATION_CONTRACT ||
  "0x0000000000000000000000000000000000000000";

const CACHE_STALE_TIME = 30_000; // 30s — matches registry API cache

// ─── On-Chain ABI (minimal) ────────────────────────────────────

const ON_CHAIN_ABI = [
  "event ProbeRecorded(address indexed service, address indexed probe, bool success, uint256 latencyMs, uint256 qualityBps, bytes32 txRef, uint256 timestamp)",
  "function owner() view returns (address)",
  "function authorizedProbes(address) view returns (bool)",
  "function getAllServices() view returns (address[])",
  "function serviceRecords(address) view returns (string name, string endpoint, string category, address wallet, bool active, uint256 registeredAt)",
  "function PROBE_HISTORY_CAP() view returns (uint256)",
  "function BPS_SCALE() view returns (uint256)",
];

// ─── On-Chain Helpers ──────────────────────────────────────────

function getOnChainProvider(): ethers.JsonRpcProvider {
  return new ethers.JsonRpcProvider(KITE_RPC_URL, KITE_CHAIN_ID, {
    staticNetwork: true,
  });
}

function getOnChainContract(): ethers.Contract {
  return new ethers.Contract(CONTRACT_ADDRESS, ON_CHAIN_ABI, getOnChainProvider());
}

// ─── Raw API Functions ──────────────────────────────────────────

/**
 * Fetch all service scores from the registry API.
 * Returns null on error so React Query can distinguish loading vs failure.
 */
async function fetchAllServices(): Promise<ServicesResponse | null> {
  try {
    const { data } = await axios.get<ServicesResponse>(
      `${REGISTRY_URL}/api/services`,
      { timeout: 8000 }
    );
    return data;
  } catch (err) {
    console.error("[contractReader] fetchAllServices failed:", err);
    return null;
  }
}

/**
 * Fetch aggregate network statistics.
 */
async function fetchNetworkStats(): Promise<NetworkStats | null> {
  try {
    const { data } = await axios.get<NetworkStats>(
      `${REGISTRY_URL}/api/stats`,
      { timeout: 8000 }
    );
    return data;
  } catch (err) {
    console.error("[contractReader] fetchNetworkStats failed:", err);
    return null;
  }
}

/**
 * Fetch a single service's detail and recent probe history.
 */
async function fetchServiceDetail(
  address: string
): Promise<ServiceDetail | null> {
  try {
    const { data } = await axios.get<ServiceDetail>(
      `${REGISTRY_URL}/api/services/${address}`,
      { timeout: 8000 }
    );
    return data;
  } catch (err) {
    console.error(
      `[contractReader] fetchServiceDetail(${address}) failed:`,
      err
    );
    return null;
  }
}

/**
 * Build an explorer URL for a transaction hash.
 */
export function getOnChainProofUrl(txHash: string): string {
  return `${KITE_EXPLORER_URL}/tx/${txHash}`;
}

/**
 * Build an explorer URL for an address.
 */
export function getAddressUrl(address: string): string {
  return `${KITE_EXPLORER_URL}/address/${address}`;
}

// ─── React Query Hooks ──────────────────────────────────────────

/**
 * Hook: Fetch all service scores.
 * Stale time 30s — aligned with registry cache.
 */
export function useServiceScores() {
  return useQuery({
    queryKey: ["services"],
    queryFn: fetchAllServices,
    staleTime: CACHE_STALE_TIME,
    refetchInterval: CACHE_STALE_TIME,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
  });
}

/**
 * Hook: Fetch aggregate network stats.
 */
export function useNetworkStats() {
  return useQuery({
    queryKey: ["networkStats"],
    queryFn: fetchNetworkStats,
    staleTime: CACHE_STALE_TIME,
    refetchInterval: CACHE_STALE_TIME,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
  });
}

/**
 * Hook: Fetch a single service detail with probe history.
 */
export function useServiceDetail(address: string | undefined) {
  return useQuery({
    queryKey: ["serviceDetail", address],
    queryFn: () => (address ? fetchServiceDetail(address) : null),
    enabled: !!address,
    staleTime: CACHE_STALE_TIME,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
  });
}

/**
 * Build an explorer URL for a transaction.
 */
export function getTxExplorerUrl(txHash: string): string {
  return `${KITE_EXPLORER_URL}/tx/${txHash}`;
}

/**
 * Hook: Fetch probe histories for ALL services in parallel.
 * Used by the ActivitySparklines section to render per-service charts.
 * Returns a Map<address, ProbeResult[]> for O(1) lookup.
 */
export function useServiceHistories(addresses: string[]) {
  return useQuery({
    queryKey: ["serviceHistories", addresses.sort().join(",")],
    queryFn: async () => {
      const results = await Promise.allSettled(
        addresses.map((addr) => fetchServiceDetail(addr))
      );
      const map = new Map<string, ProbeResult[]>();
      results.forEach((result, idx) => {
        const addr = addresses[idx];
        if (result.status === "fulfilled" && result.value) {
          map.set(addr, result.value.history ?? []);
        } else {
          map.set(addr, []);
        }
      });
      return map;
    },
    enabled: addresses.length > 0,
    staleTime: CACHE_STALE_TIME,
    refetchInterval: CACHE_STALE_TIME * 2, // Less frequent — sparklines don't need 30s refresh
    retry: 1,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
  });
}

/**
 * Utility: Force refresh all service data.
 * Useful after receiving a probe event via SSE.
 */
export function useRefreshServices() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["services"] });
    queryClient.invalidateQueries({ queryKey: ["networkStats"] });
    queryClient.invalidateQueries({ queryKey: ["serviceDetail"] });
    queryClient.invalidateQueries({ queryKey: ["serviceHistories"] });
  };
}

// ─── On-Chain React Query Hooks ────────────────────────────────

/**
 * Fetch all ProbeRecorded events from the last N blocks.
 * Returns sorted newest-first with decoded event data.
 */
async function fetchOnChainProbeEvents(
  blockRange = 5000
): Promise<OnChainProbeEvent[]> {
  try {
    const provider = getOnChainProvider();
    const contract = getOnChainContract();
    const currentBlock = await provider.getBlockNumber();
    const fromBlock = Math.max(0, currentBlock - blockRange);

    const filter = contract.filters.ProbeRecorded();
    const events = await contract.queryFilter(filter, fromBlock, "latest");

    // Decode and sort newest-first
    const decoded: OnChainProbeEvent[] = events.map((log) => {
      const parsed = contract.interface.parseLog({
        topics: log.topics as string[],
        data: log.data,
      });

      return {
        txHash: log.transactionHash,
        service: parsed?.args[0] ?? ethers.ZeroAddress,
        probe: parsed?.args[1] ?? ethers.ZeroAddress,
        success: parsed?.args[2] ?? false,
        latencyMs: Number(parsed?.args[3] ?? 0),
        qualityBps: Number(parsed?.args[4] ?? 0),
        txRef: parsed?.args[5] ?? ethers.ZeroHash,
        timestamp: Number(parsed?.args[6] ?? 0),
        blockNumber: log.blockNumber,
      };
    });

    decoded.sort((a, b) => b.blockNumber - a.blockNumber);
    return decoded;
  } catch (err) {
    console.error("[contractReader] fetchOnChainProbeEvents failed:", err);
    return [];
  }
}

/**
 * Hook: Fetch all on-chain ProbeRecorded events from last 5000 blocks.
 */
export function useOnChainProbeEvents(blockRange = 5000) {
  return useQuery({
    queryKey: ["onChainProbeEvents", blockRange],
    queryFn: () => fetchOnChainProbeEvents(blockRange),
    staleTime: CACHE_STALE_TIME * 2, // 60s — on-chain reads are slower
    refetchInterval: CACHE_STALE_TIME * 2,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
  });
}

/**
 * Fetch the latest block number from Kite testnet.
 */
async function fetchLatestBlock(): Promise<{
  number: number;
  timestamp: number;
}> {
  try {
    const provider = getOnChainProvider();
    const blockNumber = await provider.getBlockNumber();
    const block = await provider.getBlock(blockNumber);
    return {
      number: blockNumber,
      timestamp: block?.timestamp ?? 0,
    };
  } catch (err) {
    console.error("[contractReader] fetchLatestBlock failed:", err);
    return { number: 0, timestamp: 0 };
  }
}

/**
 * Hook: Poll latest block number every 12 seconds (Kite block time).
 */
export function useLatestBlock() {
  return useQuery({
    queryKey: ["latestBlock"],
    queryFn: fetchLatestBlock,
    staleTime: 12_000,
    refetchInterval: 12_000,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
  });
}

/**
 * Fetch contract info: owner, authorized probes (derived from events), etc.
 */
async function fetchContractInfo(): Promise<ContractInfo> {
  try {
    const contract = getOnChainContract();
    const provider = getOnChainProvider();

    const [owner, probeCap, currentBlock] = await Promise.all([
      contract.owner() as Promise<string>,
      contract.PROBE_HISTORY_CAP() as Promise<bigint>,
      provider.getBlockNumber(),
    ]);

    // Get all ProbeRecorded events to derive authorized probes and count
    const fromBlock = Math.max(0, currentBlock - 5000);
    const filter = contract.filters.ProbeRecorded();
    const events = await contract.queryFilter(filter, fromBlock, "latest");

    // Derive authorized probes from unique probe addresses in events
    const probeSet = new Set<string>();
    events.forEach((log) => {
      const parsed = contract.interface.parseLog({
        topics: log.topics as string[],
        data: log.data,
      });
      if (parsed?.args[1]) {
        probeSet.add(parsed.args[1].toLowerCase());
      }
    });

    return {
      address: CONTRACT_ADDRESS,
      owner,
      authorizedProbes: Array.from(probeSet),
      totalEvents: events.length,
      deployedBlock: null, // Would need deployment tracking
      probeHistoryCap: Number(probeCap),
    };
  } catch (err) {
    console.error("[contractReader] fetchContractInfo failed:", err);
    return {
      address: CONTRACT_ADDRESS,
      owner: ethers.ZeroAddress,
      authorizedProbes: [],
      totalEvents: 0,
      deployedBlock: null,
      probeHistoryCap: 100,
    };
  }
}

/**
 * Hook: Read contract info (owner, authorized probes, total events).
 */
export function useContractInfo() {
  return useQuery({
    queryKey: ["contractInfo"],
    queryFn: fetchContractInfo,
    staleTime: CACHE_STALE_TIME * 2,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
  });
}

/**
 * Verify a transaction hash by fetching its receipt and checking
 * for a valid ProbeRecorded event from the NetAgentReputation contract.
 */
export async function verifyTransaction(
  txHash: string
): Promise<VerificationResult> {
  try {
    // Basic format validation
    if (!txHash.startsWith("0x") || txHash.length !== 66) {
      return {
        valid: false,
        message: "Invalid format — expected 0x-prefixed 64-char hex hash",
      };
    }

    const provider = getOnChainProvider();
    const receipt = await provider.getTransactionReceipt(txHash);

    if (!receipt) {
      return {
        valid: false,
        message: "Transaction not found on Kite Testnet",
      };
    }

    if (receipt.status === 0) {
      return {
        valid: false,
        message: "Transaction reverted on-chain",
      };
    }

    // Find a ProbeRecorded log from our contract
    const contract = getOnChainContract();
    const probeRecordedTopic = contract.interface.getEvent("ProbeRecorded")?.topicHash;

    const matchingLog = receipt.logs.find(
      (log) =>
        log.address.toLowerCase() === CONTRACT_ADDRESS.toLowerCase() &&
        log.topics[0] === probeRecordedTopic
    );

    if (!matchingLog) {
      return {
        valid: false,
        message: "Transaction does not contain a ProbeRecorded event from this contract",
      };
    }

    // Decode the event
    const parsed = contract.interface.parseLog({
      topics: matchingLog.topics as string[],
      data: matchingLog.data,
    });

    if (!parsed) {
      return {
        valid: false,
        message: "Failed to decode ProbeRecorded event",
      };
    }

    // Check if the probe (from) is authorized
    const probeAddr = parsed.args[1] as string;
    const isAuthorized = await contract.authorizedProbes(probeAddr);

    if (!isAuthorized) {
      return {
        valid: false,
        message: "ProbeRecorded event found, but from an unauthorized probe address",
        service: parsed.args[0],
        probe: probeAddr,
        success: parsed.args[2],
        latencyMs: Number(parsed.args[3]),
        qualityBps: Number(parsed.args[4]),
        blockNumber: receipt.blockNumber,
      };
    }

    return {
      valid: true,
      message: "Valid ProbeRecorded event from authorized probe",
      service: parsed.args[0],
      probe: probeAddr,
      success: parsed.args[2],
      latencyMs: Number(parsed.args[3]),
      qualityBps: Number(parsed.args[4]),
      blockNumber: receipt.blockNumber,
      timestamp: Number(parsed.args[6]),
    };
  } catch (err: any) {
    console.error("[contractReader] verifyTransaction failed:", err);
    return {
      valid: false,
      message: `Verification error: ${err?.message || "Unknown error"}`,
    };
  }
}

/**
 * Get the contract address for display.
 */
export function getContractAddress(): string {
  return CONTRACT_ADDRESS;
}

/**
 * Get the Kite RPC URL for display.
 */
export function getKiteRpcUrl(): string {
  return KITE_RPC_URL;
}
