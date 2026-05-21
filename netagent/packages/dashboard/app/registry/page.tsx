"use client";

import React from "react";
import { useServiceScores } from "@/lib/contractReader";
import { ScoreBar } from "@/components/ui/ScoreBar";
import { StatusDot } from "@/components/ui/StatusDot";
import { HashBadge } from "@/components/ui/HashBadge";
import { cn, formatLatency, formatRelativeTime } from "@/lib/utils";
import { LayoutGrid } from "lucide-react";

export default function ServiceRegistryPage() {
  const { data: servicesData, isLoading } = useServiceScores();
  const services = servicesData?.services ?? [];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-2 text-na-text-muted">
        <LayoutGrid className="w-4 h-4" />
        <span className="text-sm font-mono">
          {services.length} registered services
        </span>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-sm shimmer" />
          ))}
        </div>
      ) : services.length === 0 ? (
        <div className="bg-na-surface border border-na-border-default rounded-sm p-8 text-center">
          <p className="text-sm text-na-text-muted">
            No services registered yet. Register services via the on-chain contract.
          </p>
        </div>
      ) : (
        <div className="bg-na-surface border border-na-border-default rounded-sm overflow-hidden">
          {/* Header */}
          <div className="grid grid-cols-[1fr_100px_100px_80px_80px_100px_120px] gap-2 px-3 py-2 border-b border-na-border-faint text-[10px] text-na-text-muted uppercase tracking-wide">
            <span>Service</span>
            <span>Composite</span>
            <span>Reliability</span>
            <span>Latency</span>
            <span>Probes</span>
            <span>Category</span>
            <span>Last Probe</span>
          </div>
          {/* Rows */}
          <div className="divide-y divide-na-border-faint">
            {services.map((svc) => (
              <div
                key={svc.address}
                className={cn(
                  "grid grid-cols-[1fr_100px_100px_80px_80px_100px_120px] gap-2 items-center px-3 py-2.5",
                  "hover:bg-na-overlay transition-colors duration-100"
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <StatusDot
                    status={svc.isHealthy ? "online" : "offline"}
                    size="sm"
                  />
                  <span className="text-sm text-na-text-primary truncate">
                    {svc.name}
                  </span>
                  <HashBadge hash={svc.address} type="address" />
                </div>
                <div className="min-w-0">
                  <ScoreBar score={svc.compositeScore} showLabel />
                </div>
                <div className="min-w-0">
                  <ScoreBar score={svc.reliability} showLabel />
                </div>
                <span className="text-xs font-mono text-na-text-secondary">
                  {formatLatency(svc.avgLatency)}
                </span>
                <span className="text-xs font-mono text-na-text-secondary">
                  {svc.totalProbes}
                </span>
                <span className="text-xs text-na-text-secondary truncate">
                  {svc.category}
                </span>
                <span className="text-[10px] font-mono text-na-text-muted">
                  {formatRelativeTime(svc.lastProbeTime)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
