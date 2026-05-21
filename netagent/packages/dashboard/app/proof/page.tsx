"use client";

import React, { useState, useMemo, useCallback } from "react";
import {
  useOnChainProbeEvents,
  useContractInfo,
  useLatestBlock,
  useServiceScores,
  verifyTransaction,
  getTxExplorerUrl,
  getAddressUrl,
  getContractAddress,
  type OnChainProbeEvent,
  type VerificationResult,
} from "@/lib/contractReader";
import { StatusDot } from "@/components/ui/StatusDot";
import { HashBadge } from "@/components/ui/HashBadge";
import {
  cn,
  formatLatency,
  formatRelativeTime,
} from "@/lib/utils";
import {
  Shield,
  ChevronLeft,
  ChevronRight,
  Search,
  CheckCircle,
  XCircle,
  FileCode2,
  Clock,
  Link2,
  Loader2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";

// ─── Constants ──────────────────────────────────────────────────

const PAGE_SIZE = 20;

// Contract function signatures for the ABI display
const CONTRACT_FUNCTIONS = [
  "registerService(address, string, string, string, address)",
  "deregisterService(address)",
  "authorizeProbe(address)",
  "revokeProbe(address)",
  "recordProbe(address, bool, uint256, uint256, bytes32)",
  "getCompositeScore(address) → uint256",
  "getReliability(address) → uint256",
  "getAvgLatency(address) → uint256",
  "getAvgQuality(address) → uint256",
  "getProbeHistory(address, uint256) → ProbeResult[]",
  "getAllServices() → address[]",
  "getServiceFull(address) → (record, stats, score)",
  "isHealthy(address) → bool",
  "owner() → address",
  "authorizedProbes(address) → bool",
  "PROBE_HISTORY_CAP → uint256",
  "BPS_SCALE → uint256",
];

// ─── Helpers ────────────────────────────────────────────────────

/** Latency color class based on speed tiers */
function latencyColor(ms: number): string {
  if (ms < 500) return "text-na-online";
  if (ms < 2000) return "text-na-warn";
  return "text-na-offline";
}

/** Format a Unix timestamp to HH:MM:SS UTC */
function formatUTCTime(ts: number): string {
  if (!ts) return "—";
  const d = new Date(ts > 1e12 ? ts : ts * 1000);
  return d.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "UTC",
  }) + " UTC";
}

/** Format a Unix timestamp to a full date string */
function formatBlockTimestamp(ts: number): string {
  if (!ts) return "—";
  const d = new Date(ts > 1e12 ? ts : ts * 1000);
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    hour12: false,
  }) + " UTC";
}

// ─── Skeleton Components ────────────────────────────────────────

function TableSkeleton() {
  return (
    <div className="space-y-1">
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 py-2 px-2 animate-pulse"
        >
          <span className="w-24 h-3 bg-na-border-faint rounded-sm" />
          <span className="w-20 h-3 bg-na-border-faint rounded-sm" />
          <span className="w-16 h-3 bg-na-border-faint rounded-sm" />
          <span className="w-8 h-3 bg-na-border-faint rounded-sm" />
          <span className="w-12 h-3 bg-na-border-faint rounded-sm" />
          <span className="w-12 h-3 bg-na-border-faint rounded-sm" />
          <span className="w-14 h-3 bg-na-border-faint rounded-sm" />
          <span className="w-16 h-3 bg-na-border-faint rounded-sm" />
        </div>
      ))}
    </div>
  );
}

// ─── Contract Info Card ─────────────────────────────────────────

function ContractInfoCard() {
  const { data: contractInfo, isLoading } = useContractInfo();
  const [abiExpanded, setAbiExpanded] = useState(false);
  const contractAddress = getContractAddress();

  return (
    <div className="bg-na-surface border border-na-border-default rounded-sm p-4 animate-fade-in">
      {/* Title row */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-na-accent-bright" />
          <h2 className="text-sm font-medium text-na-text-primary">
            Reputation Contract
          </h2>
        </div>
        <span className="bg-na-accent-dim text-na-accent-bright rounded-sm px-1.5 py-0.5 text-[10px] font-mono">
          Kite Testnet
        </span>
      </div>

      {isLoading ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-4 bg-na-border-faint rounded-sm w-3/4" />
          <div className="h-4 bg-na-border-faint rounded-sm w-1/2" />
          <div className="h-4 bg-na-border-faint rounded-sm w-2/3" />
        </div>
      ) : (
        <div className="space-y-3">
          {/* Contract address */}
          <div>
            <span className="text-[10px] uppercase text-na-text-muted tracking-wide block mb-1">
              Address
            </span>
            <div className="flex items-center gap-2">
              <HashBadge
                hash={contractInfo?.address || contractAddress}
                type="address"
                explorerUrl={getAddressUrl(contractInfo?.address || contractAddress)}
              />
              <a
                href={getAddressUrl(contractInfo?.address || contractAddress)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[10px] text-na-accent-bright hover:text-na-accent-default transition-colors"
              >
                View on KiteScan
                <ExternalLink className="w-[10px] h-[10px]" />
              </a>
            </div>
          </div>

          {/* Deployed info */}
          <div>
            <span className="text-[10px] uppercase text-na-text-muted tracking-wide block mb-1">
              Deployed
            </span>
            <span className="text-xs font-mono text-na-text-secondary">
              {contractInfo?.deployedBlock
                ? `Block #${contractInfo.deployedBlock.toLocaleString()}`
                : "Block #—"}{" "}
              | {contractInfo?.deployedBlock ? "Deployed on-chain" : "See KiteScan for deploy info"}
            </span>
          </div>

          {/* Owner */}
          <div>
            <span className="text-[10px] uppercase text-na-text-muted tracking-wide block mb-1">
              Owner
            </span>
            <HashBadge
              hash={contractInfo?.owner || "0x0000000000000000000000000000000000000000"}
              type="address"
              explorerUrl={getAddressUrl(contractInfo?.owner || "")}
            />
          </div>

          {/* ABI collapsible */}
          <div>
            <button
              type="button"
              onClick={() => setAbiExpanded(!abiExpanded)}
              className="flex items-center gap-1.5 text-[10px] uppercase text-na-text-muted tracking-wide hover:text-na-text-secondary transition-colors"
            >
              <FileCode2 className="w-3 h-3" />
              View ABI
              {abiExpanded ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
            {abiExpanded && (
              <div className="mt-2 bg-na-base border border-na-border-faint rounded-sm p-2 max-h-48 overflow-y-auto">
                {CONTRACT_FUNCTIONS.map((fn, i) => (
                  <div
                    key={i}
                    className="text-[11px] font-mono text-na-text-code leading-relaxed py-0.5"
                  >
                    {fn}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Authorized probes */}
          <div>
            <span className="text-[10px] uppercase text-na-text-muted tracking-wide block mb-1.5">
              Authorized Probes
            </span>
            {contractInfo?.authorizedProbes.length ? (
              <div className="flex flex-wrap gap-1.5">
                {contractInfo.authorizedProbes.map((probe) => (
                  <HashBadge
                    key={probe}
                    hash={probe}
                    type="address"
                    explorerUrl={getAddressUrl(probe)}
                  />
                ))}
              </div>
            ) : (
              <span className="text-xs text-na-text-muted font-mono">
                No probe events detected in last 5000 blocks
              </span>
            )}
          </div>

          {/* Total events */}
          <div>
            <span className="text-[10px] uppercase text-na-text-muted tracking-wide block mb-1">
              Events Emitted
            </span>
            <span className="text-sm font-mono text-na-text-primary">
              {contractInfo?.totalEvents.toLocaleString() ?? 0}{" "}
              <span className="text-na-text-muted text-xs">ProbeRecorded events</span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Live Block Card ────────────────────────────────────────────

function LiveBlockCard() {
  const { data: blockData, isLoading } = useLatestBlock();

  return (
    <div className="bg-na-surface border border-na-border-default rounded-sm p-4 mt-3 animate-fade-in">
      {/* Title row with live indicator */}
      <div className="flex items-center gap-2 mb-3">
        <StatusDot status="online" size="sm" />
        <h2 className="text-sm font-medium text-na-text-primary">
          Live Block
        </h2>
        <span className="text-[10px] font-mono text-na-online ml-auto">
          live
        </span>
      </div>

      {isLoading ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-5 bg-na-border-faint rounded-sm w-2/3" />
          <div className="h-4 bg-na-border-faint rounded-sm w-1/2" />
        </div>
      ) : (
        <div className="space-y-2">
          <div>
            <span className="text-[10px] uppercase text-na-text-muted tracking-wide block mb-0.5">
              Latest Block
            </span>
            <span className="text-lg font-mono text-na-accent-bright font-semibold">
              #{blockData?.number.toLocaleString() ?? "—"}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-na-text-muted tracking-wide block mb-0.5">
              Timestamp
            </span>
            <span className="text-xs font-mono text-na-text-secondary">
              {blockData?.timestamp
                ? formatUTCTime(blockData.timestamp)
                : "—"}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-na-text-muted tracking-wide block mb-0.5">
              Chain ID
            </span>
            <span className="text-xs font-mono text-na-text-secondary">
              2368 (Kite Testnet)
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Verify Probe Section ───────────────────────────────────────

function VerifyProbeSection() {
  const [txInput, setTxInput] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);

  const handleVerify = useCallback(async () => {
    const trimmed = txInput.trim();
    if (!trimmed) return;

    setIsVerifying(true);
    setResult(null);

    try {
      const verification = await verifyTransaction(trimmed);
      setResult(verification);
    } catch {
      setResult({
        valid: false,
        message: "Unexpected error during verification",
      });
    } finally {
      setIsVerifying(false);
    }
  }, [txInput]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !isVerifying) {
        handleVerify();
      }
    },
    [handleVerify, isVerifying]
  );

  return (
    <div className="bg-na-surface border border-na-border-default rounded-sm p-4 mt-3 animate-fade-in">
      {/* Title */}
      <div className="flex items-center gap-2 mb-3">
        <Search className="w-4 h-4 text-na-accent-bright" />
        <h2 className="text-sm font-medium text-na-text-primary">
          Verify Any Probe
        </h2>
      </div>

      {/* Input row */}
      <div className="flex gap-2">
        <input
          type="text"
          value={txInput}
          onChange={(e) => setTxInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="0x... transaction hash"
          className={cn(
            "flex-1 h-8 px-2 text-xs font-mono",
            "bg-na-base border border-na-border-default rounded-sm",
            "text-na-text-primary placeholder:text-na-text-muted",
            "focus:border-na-accent-bright focus:outline-none transition-colors"
          )}
        />
        <button
          type="button"
          onClick={handleVerify}
          disabled={isVerifying || !txInput.trim()}
          className={cn(
            "h-8 px-3 text-xs font-medium rounded-sm",
            "bg-na-accent-default text-na-base",
            "hover:bg-na-accent-bright transition-colors",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            "inline-flex items-center gap-1.5"
          )}
        >
          {isVerifying ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin" />
              Verifying
            </>
          ) : (
            "Verify"
          )}
        </button>
      </div>

      {/* Result display */}
      {result && (
        <div
          className={cn(
            "mt-3 rounded-sm p-3 border",
            result.valid
              ? "bg-na-online/5 border-na-online/30"
              : "bg-na-offline/5 border-na-offline/30"
          )}
        >
          {/* Status message */}
          <div className="flex items-start gap-2">
            {result.valid ? (
              <CheckCircle className="w-4 h-4 text-na-online flex-shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-na-offline flex-shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <span
                className={cn(
                  "text-sm font-medium block",
                  result.valid ? "text-na-online" : "text-na-offline"
                )}
              >
                {result.valid ? "Valid ProbeRecorded event from authorized probe ✓" : "Verification Failed"}
              </span>
              <span className="text-xs text-na-text-muted block mt-0.5">
                {result.message}
              </span>
            </div>
          </div>

          {/* Decoded details */}
          {result.valid && result.service && (
            <div className="mt-3 space-y-2 pl-6">
              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <div>
                  <span className="text-na-text-muted block text-[10px] uppercase">
                    Service
                  </span>
                  <HashBadge
                    hash={result.service}
                    type="address"
                    explorerUrl={getAddressUrl(result.service)}
                  />
                </div>
                <div>
                  <span className="text-na-text-muted block text-[10px] uppercase">
                    Probe
                  </span>
                  <HashBadge
                    hash={result.probe || ""}
                    type="address"
                    explorerUrl={getAddressUrl(result.probe || "")}
                  />
                </div>
                <div>
                  <span className="text-na-text-muted block text-[10px] uppercase">
                    Success
                  </span>
                  <span
                    className={cn(
                      result.success ? "text-na-online" : "text-na-offline"
                    )}
                  >
                    {result.success ? "✓ true" : "✗ false"}
                  </span>
                </div>
                <div>
                  <span className="text-na-text-muted block text-[10px] uppercase">
                    Latency
                  </span>
                  <span className={cn(latencyColor(result.latencyMs ?? 0))}>
                    {formatLatency(result.latencyMs ?? 0)}
                  </span>
                </div>
                <div>
                  <span className="text-na-text-muted block text-[10px] uppercase">
                    Quality
                  </span>
                  <span className="text-na-text-secondary">
                    {result.qualityBps?.toLocaleString()}/10000
                  </span>
                </div>
                <div>
                  <span className="text-na-text-muted block text-[10px] uppercase">
                    Block
                  </span>
                  <span className="text-na-text-secondary">
                    #{result.blockNumber?.toLocaleString()}
                  </span>
                </div>
              </div>
              {result.timestamp ? (
                <div className="text-xs text-na-text-muted">
                  <Clock className="w-3 h-3 inline mr-1" />
                  {formatBlockTimestamp(result.timestamp)}
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Probe Attestation Row ──────────────────────────────────────

interface ProbeAttestationRowProps {
  event: OnChainProbeEvent;
  serviceNameMap: Map<string, string>;
}

function ProbeAttestationRow({ event, serviceNameMap }: ProbeAttestationRowProps) {
  const serviceName =
    serviceNameMap.get(event.service.toLowerCase()) ||
    serviceNameMap.get(event.service) ||
    null;

  return (
    <tr className="border-b border-na-border-faint hover:bg-na-subtle transition-colors duration-75">
      {/* TX HASH */}
      <td className="py-2 px-2">
        <HashBadge
          hash={event.txHash}
          type="tx"
          explorerUrl={getTxExplorerUrl(event.txHash)}
        />
      </td>
      {/* SERVICE */}
      <td className="py-2 px-2">
        <div className="flex flex-col gap-0.5 min-w-0">
          {serviceName && (
            <span className="text-xs text-na-text-primary truncate max-w-[120px]">
              {serviceName}
            </span>
          )}
          <HashBadge
            hash={event.service}
            type="address"
            explorerUrl={getAddressUrl(event.service)}
          />
        </div>
      </td>
      {/* PROBE */}
      <td className="py-2 px-2">
        <span className="text-xs font-mono text-na-text-secondary">
          {event.probe.slice(0, 10)}...
        </span>
      </td>
      {/* SUCCESS */}
      <td className="py-2 px-2 text-center">
        {event.success ? (
          <span className="text-na-online text-sm">✓</span>
        ) : (
          <span className="text-na-offline text-sm">✗</span>
        )}
      </td>
      {/* LATENCY */}
      <td className="py-2 px-2">
        <span className={cn("text-xs font-mono tabular-nums", latencyColor(event.latencyMs))}>
          {event.latencyMs}ms
        </span>
      </td>
      {/* QUALITY */}
      <td className="py-2 px-2">
        <span className="text-xs font-mono text-na-text-secondary tabular-nums">
          {event.qualityBps.toLocaleString()}/10000
        </span>
      </td>
      {/* BLOCK */}
      <td className="py-2 px-2">
        <span className="text-xs font-mono text-na-text-muted tabular-nums">
          #{event.blockNumber.toLocaleString()}
        </span>
      </td>
      {/* TIME */}
      <td className="py-2 px-2">
        <span className="text-xs text-na-text-muted whitespace-nowrap">
          {formatRelativeTime(event.timestamp)}
        </span>
      </td>
    </tr>
  );
}

// ─── Probe Attestation Log ──────────────────────────────────────

function ProbeAttestationLog() {
  const { data: events, isLoading, refetch } = useOnChainProbeEvents(5000);
  const { data: servicesData } = useServiceScores();
  const [currentPage, setCurrentPage] = useState(0);

  // Build service name lookup map (case-insensitive)
  const serviceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (servicesData?.services ?? []).forEach((s) => {
      map.set(s.address, s.name);
      map.set(s.address.toLowerCase(), s.name);
    });
    return map;
  }, [servicesData]);

  const allEvents = events ?? [];
  const totalPages = Math.max(1, Math.ceil(allEvents.length / PAGE_SIZE));
  const pageEvents = allEvents.slice(
    currentPage * PAGE_SIZE,
    (currentPage + 1) * PAGE_SIZE
  );

  const handlePrev = useCallback(() => {
    setCurrentPage((p) => Math.max(0, p - 1));
  }, []);

  const handleNext = useCallback(() => {
    setCurrentPage((p) => Math.min(totalPages - 1, p + 1));
  }, [totalPages]);

  const handleLoadMore = useCallback(() => {
    // Refetch with wider range (this won't actually extend beyond 5000
    // in the current implementation, but we refresh the data)
    refetch();
  }, [refetch]);

  return (
    <section className="animate-fade-in">
      {/* Title */}
      <div className="mb-3">
        <h2 className="text-sm font-medium text-na-text-primary">
          All On-Chain Probe Attestations
        </h2>
        <p className="text-[11px] text-na-text-muted mt-0.5 font-mono">
          Fetched directly from contract event logs. Sorted newest first.
        </p>
      </div>

      {isLoading ? (
        <div className="bg-na-surface border border-na-border-default rounded-sm p-2">
          <TableSkeleton />
        </div>
      ) : allEvents.length === 0 ? (
        <div className="bg-na-surface border border-na-border-default rounded-sm p-8 text-center">
          <AlertTriangle className="w-5 h-5 text-na-text-muted mx-auto mb-2" />
          <p className="text-sm text-na-text-muted">
            No probe events found in last 5000 blocks
          </p>
          <p className="text-xs text-na-text-muted mt-1 font-mono">
            Deploy the contract and run probes to generate on-chain attestations
          </p>
        </div>
      ) : (
        <>
          {/* Table */}
          <div className="bg-na-surface border border-na-border-default rounded-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                {/* Header */}
                <thead>
                  <tr className="border-b border-na-border-default bg-na-overlay">
                    <th className="py-2 px-2 text-[10px] uppercase text-na-text-muted tracking-wide font-medium">
                      TX HASH
                    </th>
                    <th className="py-2 px-2 text-[10px] uppercase text-na-text-muted tracking-wide font-medium">
                      SERVICE
                    </th>
                    <th className="py-2 px-2 text-[10px] uppercase text-na-text-muted tracking-wide font-medium">
                      PROBE
                    </th>
                    <th className="py-2 px-2 text-[10px] uppercase text-na-text-muted tracking-wide font-medium text-center">
                      SUCCESS
                    </th>
                    <th className="py-2 px-2 text-[10px] uppercase text-na-text-muted tracking-wide font-medium">
                      LATENCY
                    </th>
                    <th className="py-2 px-2 text-[10px] uppercase text-na-text-muted tracking-wide font-medium">
                      QUALITY
                    </th>
                    <th className="py-2 px-2 text-[10px] uppercase text-na-text-muted tracking-wide font-medium">
                      BLOCK
                    </th>
                    <th className="py-2 px-2 text-[10px] uppercase text-na-text-muted tracking-wide font-medium">
                      TIME
                    </th>
                  </tr>
                </thead>
                {/* Body */}
                <tbody>
                  {pageEvents.map((event, idx) => (
                    <ProbeAttestationRow
                      key={`${event.txHash}-${event.blockNumber}-${idx}`}
                      event={event}
                      serviceNameMap={serviceNameMap}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-na-text-muted font-mono">
              {allEvents.length} event{allEvents.length !== 1 ? "s" : ""} | Page{" "}
              {currentPage + 1} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrev}
                disabled={currentPage === 0}
                className={cn(
                  "h-7 px-2 text-xs font-mono rounded-sm",
                  "bg-na-surface border border-na-border-default text-na-text-secondary",
                  "hover:border-na-border-strong hover:text-na-text-primary transition-colors",
                  "disabled:opacity-30 disabled:cursor-not-allowed",
                  "inline-flex items-center gap-1"
                )}
              >
                <ChevronLeft className="w-3 h-3" />
                Prev
              </button>
              <button
                type="button"
                onClick={handleNext}
                disabled={currentPage >= totalPages - 1}
                className={cn(
                  "h-7 px-2 text-xs font-mono rounded-sm",
                  "bg-na-surface border border-na-border-default text-na-text-secondary",
                  "hover:border-na-border-strong hover:text-na-text-primary transition-colors",
                  "disabled:opacity-30 disabled:cursor-not-allowed",
                  "inline-flex items-center gap-1"
                )}
              >
                Next
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Load more from chain */}
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={handleLoadMore}
              className={cn(
                "h-7 px-3 text-xs font-mono rounded-sm",
                "bg-na-surface border border-na-border-default text-na-text-muted",
                "hover:border-na-border-strong hover:text-na-text-secondary transition-colors",
                "inline-flex items-center gap-1.5"
              )}
            >
              <Link2 className="w-3 h-3" />
              Refresh from chain
            </button>
          </div>
        </>
      )}
    </section>
  );
}

// ─── On-Chain Proof Page ────────────────────────────────────────

export default function OnChainProofPage() {
  return (
    <div className="animate-fade-in h-full flex flex-col lg:flex-row gap-4">
      {/* ── Left Column (55%): Probe Attestation Log ── */}
      <div className="lg:w-[55%] min-w-0 overflow-y-auto">
        <ProbeAttestationLog />
      </div>

      {/* ── Right Column (45%): Contract Info + Live Block + Verify ── */}
      <div className="lg:w-[45%] min-w-0 overflow-y-auto">
        <ContractInfoCard />
        <LiveBlockCard />
        <VerifyProbeSection />
      </div>
    </div>
  );
}
