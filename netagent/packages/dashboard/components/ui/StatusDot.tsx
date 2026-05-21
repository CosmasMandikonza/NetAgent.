"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface StatusDotProps {
  status: "online" | "warn" | "offline" | "pending";
  size?: "sm" | "md";
}

const SIZE_MAP = {
  sm: 16,
  md: 24,
} as const;

const INNER_SIZE_MAP = {
  sm: 8,
  md: 12,
} as const;

const STATUS_COLORS = {
  online: "bg-na-online",
  warn: "bg-na-warn",
  offline: "bg-na-offline",
  pending: "bg-na-pending",
} as const;

const RING_COLORS = {
  online: "border-na-online",
  warn: "border-na-warn",
  offline: "",
  pending: "border-na-pending",
} as const;

const RING_ANIMATION = {
  online: "animate-pulse-ring",
  warn: "animate-pulse-ring-slow",
  offline: "",
  pending: "animate-pulse-ring-fast",
} as const;

export function StatusDot({ status, size = "sm" }: StatusDotProps) {
  const outerSize = SIZE_MAP[size];
  const innerSize = INNER_SIZE_MAP[size];

  return (
    <div
      className={cn("relative inline-flex items-center justify-center")}
      style={{ width: outerSize, height: outerSize }}
    >
      {/* Pulsing ring */}
      {status !== "offline" && (
        <div
          className={cn(
            "absolute inset-0 rounded-full opacity-0 border-2",
            RING_COLORS[status],
            RING_ANIMATION[status]
          )}
        />
      )}
      {/* Inner dot */}
      <div
        className={cn(
          "absolute rounded-full",
          STATUS_COLORS[status],
          status === "pending" && "animate-pulse"
        )}
        style={{ width: innerSize, height: innerSize }}
      />
    </div>
  );
}
