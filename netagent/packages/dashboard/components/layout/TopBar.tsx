"use client";

import React, { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNetworkStats } from "@/lib/contractReader";

// ─── Page Title Map ─────────────────────────────────────────────

const PAGE_TITLES: Record<string, string> = {
  "/": "Live Network",
  "/registry": "Service Registry",
  "/traces": "Economic Traces",
  "/proof": "On-Chain Proof",
  "/run": "Run Agent",
};

// ─── Stat Pill Component ────────────────────────────────────────

interface StatPillProps {
  children: React.ReactNode;
}

function StatPill({ children }: StatPillProps) {
  return (
    <span className="bg-na-surface border border-na-border-default rounded-sm px-2 py-0.5 text-xs font-mono text-na-text-secondary whitespace-nowrap">
      {children}
    </span>
  );
}

// ─── TopBar Component ───────────────────────────────────────────

export function TopBar() {
  const pathname = usePathname();
  const { data: stats } = useNetworkStats();
  const [blockNumber, setBlockNumber] = useState<number | null>(null);

  // Simulate block number updates (in production, this would come from SSE or polling)
  useEffect(() => {
    const baseBlock = 1900000 + Math.floor(Date.now() / 12000);
    setBlockNumber(baseBlock);

    const interval = setInterval(() => {
      setBlockNumber((prev) => (prev ? prev + 1 : baseBlock + 1));
    }, 12000);

    return () => clearInterval(interval);
  }, []);

  const pageTitle = PAGE_TITLES[pathname] || "NetAgent";

  // Derive live stats from registry data with sensible defaults
  const probesPerMin = stats
    ? Math.round(
        (stats.totalProbes / Math.max(stats.totalServices, 1)) * 0.5
      )
    : 0;
  const totalProbes = stats?.totalProbes ?? 0;
  const reliability = stats?.avgNetworkReliability ?? 0;

  return (
    <header
      className={cn(
        "fixed top-0 right-0 z-30",
        "h-topbar",
        "bg-na-elevated border-b border-na-border-faint",
        "flex items-center justify-between px-4",
        "ml-sidebar"
      )}
    >
      {/* Left: Page title */}
      <h1 className="text-sm font-medium text-na-text-primary">
        {pageTitle}
      </h1>

      {/* Center: Live stats ticker */}
      <div className="hidden md:flex items-center gap-2">
        <StatPill>
          <span className="text-na-accent-bright">&uarr;</span>{" "}
          {probesPerMin} PROBES/MIN
        </StatPill>
        <StatPill>
          <span className="text-na-accent-bright">&shblk;</span>{" "}
          {totalProbes.toLocaleString()} TOTAL
        </StatPill>
        <StatPill>
          <span className="text-na-online">&check;</span>{" "}
          {reliability.toFixed(1)}% RELIABLE
        </StatPill>
      </div>

      {/* Right: Run Agent + Block number */}
      <div className="flex items-center gap-3">
        <Link
          href="/run"
          className={cn(
            "inline-flex items-center gap-1.5 h-7 px-3 text-xs font-medium",
            "bg-na-accent-default text-na-base rounded-sm",
            "hover:bg-na-accent-bright transition-colors duration-100",
            "active:scale-[0.97]"
          )}
        >
          <Play className="w-3 h-3" />
          Run Agent
        </Link>
        <span className="text-[10px] font-mono text-na-text-muted hidden lg:inline">
          Block #{blockNumber?.toLocaleString()}
        </span>
      </div>
    </header>
  );
}
