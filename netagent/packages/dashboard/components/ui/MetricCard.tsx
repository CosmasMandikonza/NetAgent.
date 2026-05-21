"use client";

import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string | number;
  unit?: string;
  delta?: number;
  icon?: LucideIcon;
  status?: "good" | "warn" | "bad";
}

const STATUS_ICON_COLORS = {
  good: "text-na-online",
  warn: "text-na-warn",
  bad: "text-na-offline",
} as const;

const STATUS_DELTA_COLORS = {
  positive: "text-na-online",
  negative: "text-na-offline",
} as const;

export function MetricCard({
  label,
  value,
  unit,
  delta,
  icon: Icon,
  status,
}: MetricCardProps) {
  const isDeltaPositive = delta !== undefined && delta >= 0;

  return (
    <div className="bg-na-surface border border-na-border-default rounded-sm p-3 hover:border-na-border-strong transition-colors duration-100">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="text-xs text-na-text-muted uppercase tracking-wide">
            {label}
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-semibold font-mono text-na-text-primary leading-none">
              {value}
            </span>
            {unit && (
              <span className="text-xs text-na-text-muted">{unit}</span>
            )}
          </div>
        </div>
        {Icon && (
          <Icon
            className={cn(
              "w-[14px] h-[14px] flex-shrink-0 mt-0.5",
              status ? STATUS_ICON_COLORS[status] : "text-na-text-muted"
            )}
          />
        )}
      </div>
      {delta !== undefined && (
        <div className="mt-1">
          <span
            className={cn(
              "text-[10px] font-mono",
              isDeltaPositive
                ? STATUS_DELTA_COLORS.positive
                : STATUS_DELTA_COLORS.negative
            )}
          >
            {isDeltaPositive ? "+" : ""}
            {delta.toFixed(1)}%
          </span>
        </div>
      )}
    </div>
  );
}
