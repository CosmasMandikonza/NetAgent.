"use client";

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merge Tailwind classes with clsx + tailwind-merge.
 * Handles conflicting utilities correctly.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Truncate an Ethereum address or tx hash for display.
 * Returns first 6 + "..." + last 4 characters.
 */
export function truncateHash(hash: string): string {
  if (!hash || hash.length < 12) return hash;
  return `${hash.slice(0, 6)}...${hash.slice(-4)}`;
}

/**
 * Format a basis-point score (0-10000) as a percentage string.
 * e.g. 8500 → "85.0%"
 */
export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(1)}%`;
}

/**
 * Format latency in milliseconds with appropriate unit.
 */
export function formatLatency(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Map a composite score (0-10000) to a status type.
 */
export function scoreToStatus(
  score: number
): "online" | "warn" | "offline" {
  if (score >= 8000) return "online";
  if (score >= 6000) return "warn";
  return "offline";
}

/**
 * Format a timestamp (seconds or ms) as a relative time string.
 */
export function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return "—";
  const now = Date.now();
  // Auto-detect seconds vs milliseconds
  const ts = timestamp > 1e12 ? timestamp : timestamp * 1000;
  const diff = now - ts;

  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}
