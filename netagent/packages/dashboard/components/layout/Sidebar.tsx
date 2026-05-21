"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  LayoutGrid,
  GitBranch,
  Shield,
  Play,
  Copy,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/ui/StatusDot";
import { useNetworkStats } from "@/lib/contractReader";
import { useProbeEvents } from "@/lib/probeFeed";

// ─── Navigation Items ───────────────────────────────────────────

interface NavItemDef {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}

const NAV_ITEMS: NavItemDef[] = [
  { href: "/", icon: Activity, label: "Live Network" },
  { href: "/registry", icon: LayoutGrid, label: "Service Registry" },
  { href: "/traces", icon: GitBranch, label: "Economic Traces" },
  { href: "/proof", icon: Shield, label: "On-Chain Proof" },
  { href: "/run", icon: Play, label: "Run Agent" },
];

// ─── NavItem Component ──────────────────────────────────────────

interface NavItemProps {
  item: NavItemDef;
  isActive: boolean;
  isCollapsed: boolean;
}

function NavItem({ item, isActive, isCollapsed }: NavItemProps) {
  return (
    <Link
      href={item.href}
      className={cn(
        "relative flex items-center gap-3 h-9 px-3 w-full",
        "transition-colors duration-100",
        // Active state
        isActive
          ? "bg-na-subtle text-na-text-primary"
          : "text-na-text-secondary hover:bg-na-subtle hover:text-na-text-primary",
        isCollapsed && "justify-center px-0"
      )}
    >
      {/* Left accent bar when active */}
      {isActive && (
        <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-na-accent-bright" />
      )}
      {/* Icon */}
      <item.icon
        className={cn(
          "w-4 h-4 flex-shrink-0",
          isActive ? "text-na-accent-bright" : "text-na-text-muted"
        )}
      />
      {/* Label — hidden when collapsed */}
      {!isCollapsed && (
        <span className="text-sm truncate">{item.label}</span>
      )}
    </Link>
  );
}

// ─── Sidebar Component ──────────────────────────────────────────

export function Sidebar() {
  const pathname = usePathname();
  const [contractCopied, setContractCopied] = useState(false);
  const { isConnected } = useProbeEvents();

  const { data: stats } = useNetworkStats();
  const contractAddress =
    process.env.NEXT_PUBLIC_REPUTATION_CONTRACT || "0x0000...0000";

  const handleCopyContract = useCallback(() => {
    navigator.clipboard.writeText(contractAddress).then(() => {
      setContractCopied(true);
      setTimeout(() => setContractCopied(false), 1500);
    });
  }, [contractAddress]);

  // We don't actually collapse on desktop — only on mobile via responsive CSS
  // The 56px collapsed state is for future mobile breakpoint
  const isCollapsed = false;

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 bottom-0 z-40",
        "bg-na-elevated border-r border-na-border-faint",
        "flex flex-col",
        "w-sidebar",
        "transition-all duration-sidebar"
      )}
    >
      {/* ── Logo Area ──────────────────────────────────────────── */}
      <div className="flex items-center h-topbar px-4 border-b border-na-border-faint flex-shrink-0">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-na-accent-bright tracking-tight text-sm">
            NetAgent
          </span>
          <div className="relative">
            <StatusDot status="online" size="sm" />
          </div>
          <span className="text-[10px] font-mono text-na-text-muted bg-na-surface px-1 py-0.5 rounded-sm">
            v1.0
          </span>
        </div>
      </div>

      {/* ── Navigation ─────────────────────────────────────────── */}
      <nav className="flex-1 py-2 flex flex-col gap-0.5 px-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => (
          <NavItem
            key={item.href}
            item={item}
            isActive={
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href)
            }
            isCollapsed={isCollapsed}
          />
        ))}
      </nav>

      {/* ── Bottom Section ─────────────────────────────────────── */}
      <div className="flex-shrink-0 border-t border-na-border-faint p-3 space-y-2">
        {/* Network status */}
        <div className="flex items-center gap-2">
          <StatusDot
            status={isConnected ? "online" : "offline"}
            size="sm"
          />
          <span className="text-xs text-na-text-secondary font-mono">
            Kite Testnet
          </span>
        </div>

        {/* Contract address */}
        <div className="flex items-center gap-1.5 group">
          <span className="text-[10px] font-mono text-na-text-muted truncate">
            {contractAddress.slice(0, 6)}...{contractAddress.slice(-4)}
          </span>
          <button
            type="button"
            onClick={handleCopyContract}
            className="inline-flex items-center justify-center w-3.5 h-3.5 text-na-text-muted hover:text-na-text-secondary transition-colors flex-shrink-0"
            aria-label="Copy contract address"
          >
            {contractCopied ? (
              <Check className="w-3 h-3 text-na-online" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </button>
        </div>

        {/* Stats summary */}
        {stats && (
          <div className="text-[10px] font-mono text-na-text-muted space-y-0.5">
            <div>
              {stats.totalServices} services &middot;{" "}
              {stats.healthyServices} healthy
            </div>
            <div>{stats.totalProbes} total probes</div>
          </div>
        )}
      </div>
    </aside>
  );
}
