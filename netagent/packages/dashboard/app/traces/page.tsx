"use client";

import React, { useState, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  getMockRuns,
  formatKXUSD,
  runStatusBadge,
  type AgentResult,
  type AgentStep,
  type RunStatusBadge,
} from "@/lib/agentApi";
import { getTxExplorerUrl } from "@/lib/contractReader";
import { StatusDot } from "@/components/ui/StatusDot";
import { HashBadge } from "@/components/ui/HashBadge";
import { MetricCard } from "@/components/ui/MetricCard";
import { cn, formatRelativeTime } from "@/lib/utils";
import {
  Play,
  GitBranch,
  Timer,
  Server,
  DollarSign,
  Download,
} from "lucide-react";

// ─── Status Badge Component ─────────────────────────────────────

const BADGE_STYLES: Record<RunStatusBadge, string> = {
  COMPLETE: "bg-na-online/15 text-na-online border-na-online/30",
  FAILED: "bg-na-offline/15 text-na-offline border-na-offline/30",
  RUNNING: "bg-na-pending/15 text-na-pending border-na-pending/30 animate-pulse",
};

function StatusBadge({ status }: { status: RunStatusBadge }) {
  return (
    <span
      className={cn(
        "text-[10px] font-mono font-medium px-1.5 py-0.5 rounded-sm border",
        BADGE_STYLES[status]
      )}
    >
      {status}
    </span>
  );
}

// ─── Runs List ──────────────────────────────────────────────────

interface RunsListProps {
  runs: AgentResult[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function EconomicRunsList({ runs, selectedId, onSelect }: RunsListProps) {
  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {runs.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="text-center space-y-2">
            <GitBranch className="w-6 h-6 text-na-text-muted mx-auto" />
            <p className="text-xs text-na-text-muted">No runs recorded yet</p>
            <Link
              href="/run"
              className="text-xs text-na-accent-bright hover:underline"
            >
              Run your first agent task →
            </Link>
          </div>
        </div>
      ) : (
        <div>
          {runs.map((run) => {
            const badge = runStatusBadge(run);
            const isActive = run.session_id === selectedId;
            return (
              <button
                key={run.session_id}
                type="button"
                onClick={() => onSelect(run.session_id)}
                className={cn(
                  "w-full text-left border-b border-na-border-faint p-3 transition-colors",
                  isActive
                    ? "border-l-2 border-l-na-accent-bright bg-na-subtle"
                    : "hover:bg-na-subtle"
                )}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span
                    className={cn(
                      "text-sm truncate flex-1",
                      isActive ? "text-na-text-primary" : "text-na-text-secondary"
                    )}
                  >
                    {run.task}
                  </span>
                  <StatusBadge status={badge} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-na-text-muted">
                    {formatRelativeTime(new Date(run.completed_at).getTime())}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-na-text-code">
                      {formatKXUSD(run.total_spent_wei)} KXUSD
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-[10px] font-mono text-na-text-muted">
                    {run.economic_trace.length} hops
                  </span>
                  <span className="text-[10px] font-mono text-na-text-muted">
                    {run.services_used.length} services
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Step Card ──────────────────────────────────────────────────

interface StepCardProps {
  step: AgentStep;
  isLast: boolean;
  isLive?: boolean;
}

function StepCard({ step, isLast, isLive }: StepCardProps) {
  const explorerUrl =
    step.tx_ref && step.tx_ref !== "failed" && step.tx_ref !== "local-synthesis" && step.tx_ref !== "skipped-budget" && step.tx_ref !== "skipped-no-claims"
      ? getTxExplorerUrl(step.tx_ref)
      : undefined;

  const isFailed = step.tx_ref === "failed";
  const isSkipped = step.tx_ref.startsWith("skipped-");

  return (
    <div className="flex gap-0 min-h-[80px]">
      {/* Timeline column */}
      <div className="flex flex-col items-center w-4 flex-shrink-0">
        {/* Circle */}
        <div
          className={cn(
            "w-3 h-3 rounded-full border-2 border-na-elevated flex-shrink-0 z-10",
            isFailed
              ? "bg-na-offline"
              : isSkipped
                ? "bg-na-text-muted"
                : "bg-na-accent-bright",
            isLive && "animate-pulse-ring-fast"
          )}
        />
        {/* Connecting line */}
        {!isLast && (
          <div className="w-0.5 flex-1 bg-na-accent-dim" />
        )}
      </div>

      {/* Card */}
      <div
        className={cn(
          "ml-4 mb-3 flex-1 bg-na-surface border border-na-border-default rounded-sm p-3",
          isFailed && "border-na-offline/30"
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <span className="bg-na-accent-dim text-na-accent-bright rounded-sm px-1.5 font-mono text-xs">
              Step {step.step_num}
            </span>
            <span className="text-sm text-na-text-primary">
              {step.action.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
            </span>
          </div>
          <span
            className={cn(
              "text-xs font-mono px-1.5 py-0.5 rounded-sm",
              step.latency_ms > 0
                ? "bg-na-base text-na-text-secondary"
                : "text-na-text-muted"
            )}
          >
            {step.latency_ms > 0 ? `${step.latency_ms}ms` : "—"}
          </span>
        </div>

        {/* Service row */}
        <div className="flex items-center gap-2 mb-2">
          <StatusDot
            status={isFailed ? "offline" : isSkipped ? "pending" : "online"}
            size="sm"
          />
          <span className="text-xs text-na-text-primary font-medium">
            {step.service_name}
          </span>
          <HashBadge hash={step.service_address} type="address" />
        </div>

        {/* Payment row */}
        <div className="flex items-center gap-2 mb-2 flex-wrap">
          <span className="text-xs text-na-text-code font-mono">
            {formatKXUSD(step.amount_spent_wei)} KXUSD
          </span>
          <span className="text-na-text-muted text-xs">→</span>
          <HashBadge hash={step.tx_ref} type="tx" explorerUrl={explorerUrl} />
        </div>

        {/* I/O boxes */}
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-na-base p-1.5 rounded-sm">
            <span className="text-[9px] text-na-text-muted uppercase tracking-wide block mb-0.5">
              Input
            </span>
            <span className="text-xs text-na-text-secondary font-mono leading-relaxed break-all">
              {step.input_summary || "—"}
            </span>
          </div>
          <div className="bg-na-base p-1.5 rounded-sm">
            <span className="text-[9px] text-na-text-muted uppercase tracking-wide block mb-0.5">
              Output
            </span>
            <span
              className={cn(
                "text-xs font-mono leading-relaxed break-all",
                isFailed
                  ? "text-na-offline"
                  : isSkipped
                    ? "text-na-text-muted"
                    : "text-na-online"
              )}
            >
              {step.output_summary || "—"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Empty State ────────────────────────────────────────────────

function EmptyTraceState() {
  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="text-center space-y-3 max-w-xs">
        <Play className="w-10 h-10 text-na-text-muted mx-auto" />
        <p className="text-sm text-na-text-muted">
          Select a run to view its economic trace
        </p>
        <Link
          href="/run"
          className="text-sm text-na-accent-bright hover:underline"
        >
          Or run a new agent task →
        </Link>
      </div>
    </div>
  );
}

// ─── Trace Detail Viewer ────────────────────────────────────────

interface TraceDetailProps {
  run: AgentResult;
}

function EconomicTraceViewer({ run }: TraceDetailProps) {
  const avgLatency =
    run.economic_trace.length > 0
      ? Math.round(
          run.economic_trace.reduce((sum, s) => sum + s.latency_ms, 0) /
            run.economic_trace.length
        )
      : 0;

  const handleDownloadJSON = useCallback(() => {
    const blob = new Blob([JSON.stringify(run, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `netagent-trace-${run.session_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [run]);

  return (
    <div className="flex flex-col h-full overflow-y-auto animate-fade-in">
      {/* Top metrics */}
      <div className="grid grid-cols-4 gap-2 mb-4">
        <MetricCard
          label="Total Spent"
          value={formatKXUSD(run.total_spent_wei)}
          unit="KXUSD"
          icon={DollarSign}
          status="good"
        />
        <MetricCard
          label="Hops"
          value={run.economic_trace.length}
          icon={GitBranch}
          status="good"
        />
        <MetricCard
          label="Avg Hop Latency"
          value={avgLatency > 0 ? `${avgLatency}` : "—"}
          unit={avgLatency > 0 ? "ms" : undefined}
          icon={Timer}
          status={avgLatency < 1000 ? "good" : avgLatency < 3000 ? "warn" : "bad"}
        />
        <MetricCard
          label="Services Used"
          value={run.services_used.length}
          icon={Server}
          status="good"
        />
      </div>

      {/* Trace timeline */}
      <div className="mb-4">
        <h3 className="text-sm font-medium text-na-text-primary mb-3">
          Execution Trace
        </h3>
        <div className="space-y-0">
          {run.economic_trace.map((step, idx) => (
            <StepCard
              key={`${step.step_num}-${step.timestamp}`}
              step={step}
              isLast={idx === run.economic_trace.length - 1}
            />
          ))}
        </div>
      </div>

      {/* Final report */}
      {run.report && (
        <div className="bg-na-surface border border-na-border-default rounded-sm p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-na-text-primary">
              Generated Report
            </h3>
            <span className="text-[10px] font-mono text-na-text-muted">
              {new Date(run.completed_at).toLocaleString()}
            </span>
          </div>
          <div className="text-sm text-na-text-primary leading-relaxed whitespace-pre-wrap">
            {run.report}
          </div>
          <div className="mt-3 pt-3 border-t border-na-border-faint">
            <button
              type="button"
              onClick={handleDownloadJSON}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-na-text-secondary hover:text-na-accent-bright transition-colors"
            >
              <Download className="w-3 h-3" />
              Download as JSON
            </button>
          </div>
        </div>
      )}

      {/* Error display */}
      {run.error && (
        <div className="bg-na-offline/[0.08] border border-na-offline/30 rounded-sm p-4 mb-4">
          <h3 className="text-sm font-medium text-na-offline mb-1">
            Execution Error
          </h3>
          <p className="text-xs text-na-text-secondary font-mono">
            {run.error}
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Traces Page ────────────────────────────────────────────────

export default function EconomicTracesPage() {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Use mock data for now (will work with real API when consumer-agent is running)
  const runs = useMemo(() => getMockRuns(), []);

  const selectedRun = useMemo(
    () => runs.find((r) => r.session_id === selectedId) ?? null,
    [runs, selectedId]
  );

  // Auto-select first run
  const handleSelect = useCallback((id: string) => {
    setSelectedId(id);
  }, []);

  return (
    <div className="animate-fade-in h-full flex flex-col lg:flex-row gap-4">
      {/* Left column (35%): Runs list */}
      <div className="lg:w-[35%] min-w-0 bg-na-elevated border border-na-border-faint rounded-sm overflow-hidden flex flex-col">
        <div className="px-3 py-2 border-b border-na-border-faint flex items-center justify-between">
          <h2 className="text-sm font-medium text-na-text-primary">
            Agent Runs
          </h2>
          <span className="text-[10px] font-mono text-na-text-muted">
            {runs.length} total
          </span>
        </div>
        <EconomicRunsList
          runs={runs}
          selectedId={selectedId}
          onSelect={handleSelect}
        />
      </div>

      {/* Right column (65%): Trace detail */}
      <div className="lg:w-[65%] min-w-0 flex flex-col">
        {selectedRun ? (
          <EconomicTraceViewer run={selectedRun} />
        ) : (
          <EmptyTraceState />
        )}
      </div>
    </div>
  );
}
