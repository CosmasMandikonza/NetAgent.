import { ethers } from "ethers";
import * as path from "path";
import * as fs from "fs";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ServiceScore {
  address: string;
  name: string;
  endpoint: string;
  category: string;
  compositeScore: number;
  reliability: number;
  avgLatency: number;
  avgQuality: number;
  totalProbes: number;
  isHealthy: boolean;
  lastProbeTime: number;
}

export interface ProbeResult {
  success: boolean;
  latencyMs: number;
  qualityBps: number;
  timestamp: number;
  probe: string;
  txRef: string;
}

// ─── Cache ──────────────────────────────────────────────────────────────────

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const CACHE_TTL_MS = 30_000; // 30 seconds

// ─── Contract Reader ────────────────────────────────────────────────────────

export class ContractReader {
  private provider: ethers.JsonRpcProvider;
  private contract: ethers.Contract;
  private scoresCache: CacheEntry<ServiceScore[]> | null = null;

  constructor(rpcUrl: string, contractAddress: string) {
    this.provider = new ethers.JsonRpcProvider(rpcUrl);

    // Load ABI from abi/ directory
    const abiPath = path.resolve(__dirname, "..", "abi", "NetAgentReputation.json");
    if (!fs.existsSync(abiPath)) {
      throw new Error(
        `ABI file not found at ${abiPath}. Copy from packages/contracts/artifacts/`
      );
    }
    const abiData = JSON.parse(fs.readFileSync(abiPath, "utf-8"));
    const abi = Array.isArray(abiData) ? abiData : abiData.abi;

    this.contract = new ethers.Contract(
      ethers.getAddress(contractAddress), // ensure checksum
      abi,
      this.provider
    );
  }

  /**
   * Returns the ethers Contract instance for direct access
   * (used by SSE event subscriptions and other advanced features).
   */
  getContract(): ethers.Contract {
    return this.contract;
  }

  /**
   * Fetch all registered services with their scores.
   * Results are cached for 30 seconds to reduce RPC calls.
   * Sorted by compositeScore descending.
   */
  async getAllServiceScores(): Promise<ServiceScore[]> {
    // Return cached if fresh
    if (this.scoresCache && Date.now() - this.scoresCache.timestamp < CACHE_TTL_MS) {
      return this.scoresCache.data;
    }

    try {
      // Get all service addresses
      const addresses: string[] = await this.contract.getAllServices();

      // Fetch full details for each service in parallel
      const scores: ServiceScore[] = [];

      const promises = addresses.map(async (addr) => {
        try {
          const [record, stats, score] = await this.contract.getServiceFull(addr);

          // record: (name, endpoint, category, wallet, active, registeredAt)
          // stats:  (totalProbes, successCount, totalLatencyMs, totalQualityBps, lastProbeTime, registeredAt)
          // score:  compositeScore (uint256)

          const totalProbes = Number(stats.totalProbes);
          const successCount = Number(stats.successCount);
          const totalLatencyMs = Number(stats.totalLatencyMs);
          const totalQualityBps = Number(stats.totalQualityBps);

          const reliability =
            totalProbes > 0 ? Math.round((successCount / totalProbes) * 10000) / 100 : 0;
          const avgLatency =
            totalProbes > 0 ? Math.round(totalLatencyMs / totalProbes) : 0;
          const avgQuality =
            totalProbes > 0 ? Math.round(totalQualityBps / totalProbes) : 0;

          // Check isHealthy from contract
          let isHealthy = false;
          try {
            isHealthy = await this.contract.isHealthy(addr);
          } catch {
            // If call fails (e.g., no probes yet), default to false
          }

          return {
            address: addr,
            name: record.name || record[0],
            endpoint: record.endpoint || record[1],
            category: record.category || record[2],
            compositeScore: Number(score),
            reliability,
            avgLatency,
            avgQuality,
            totalProbes,
            isHealthy,
            lastProbeTime: Number(stats.lastProbeTime),
          } as ServiceScore;
        } catch (err) {
          console.warn(`Failed to read service ${addr}:`, err);
          return null;
        }
      });

      const results = await Promise.all(promises);

      for (const r of results) {
        if (r !== null) {
          scores.push(r);
        }
      }

      // Sort by compositeScore descending
      scores.sort((a, b) => b.compositeScore - a.compositeScore);

      // Update cache
      this.scoresCache = { data: scores, timestamp: Date.now() };

      return scores;
    } catch (err) {
      // If we have stale cache, return it rather than failing
      if (this.scoresCache) {
        console.warn("Chain read failed, returning stale cache:", err);
        return this.scoresCache.data;
      }
      throw err;
    }
  }

  /**
   * Invalidate the scores cache, forcing a fresh read on next call.
   */
  invalidateCache(): void {
    this.scoresCache = null;
  }

  /**
   * Fetch probe history for a specific service.
   */
  async getServiceHistory(
    address: string,
    limit: number = 20
  ): Promise<ProbeResult[]> {
    try {
      const rawResults = await this.contract.getProbeHistory(address, limit);

      return rawResults.map(
        (r: any) =>
          ({
            success: r.success,
            latencyMs: Number(r.latencyMs),
            qualityBps: Number(r.qualityBps),
            timestamp: Number(r.timestamp),
            probe: r.probe,
            txRef: r.txRef,
          }) as ProbeResult
      );
    } catch (err) {
      console.warn(`Failed to read probe history for ${address}:`, err);
      throw err;
    }
  }

  /**
   * Get top services, optionally filtered by a task hint.
   *
   * Task hint keyword matching:
   * - "search|data|extract" → category containing "search"
   * - "verify|fact|check" → category containing "verification"
   * - Otherwise → no filter, returns top 3 by score
   */
  async getTopServices(taskHint?: string): Promise<ServiceScore[]> {
    const allScores = await this.getAllServiceScores();

    if (taskHint) {
      const hintLower = taskHint.toLowerCase();
      let filtered = allScores;

      if (/search|data|extract/.test(hintLower)) {
        filtered = allScores.filter((s) =>
          /search|data|extract/i.test(s.category)
        );
      } else if (/verify|fact|check/.test(hintLower)) {
        filtered = allScores.filter((s) =>
          /verify|fact|check|verification/i.test(s.category)
        );
      }

      return filtered.slice(0, 3);
    }

    return allScores.slice(0, 3);
  }

  /**
   * Get a single service's score by address.
   */
  async getServiceScore(address: string): Promise<ServiceScore | null> {
    const all = await this.getAllServiceScores();
    const checksumAddr = ethers.getAddress(address);
    return all.find((s) => s.address.toLowerCase() === checksumAddr.toLowerCase()) || null;
  }

  /**
   * Check if the RPC is reachable by getting the current block number.
   */
  async checkHealth(): Promise<{ rpcOk: boolean; blockNumber: number | null }> {
    try {
      const blockNumber = await this.provider.getBlockNumber();
      return { rpcOk: true, blockNumber };
    } catch {
      return { rpcOk: false, blockNumber: null };
    }
  }
}
