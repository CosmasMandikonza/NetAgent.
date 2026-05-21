"use client";

import React from "react";
import { cn, formatBps } from "@/lib/utils";

interface ScoreBarProps {
  score: number; // 0-10000
  showLabel?: boolean;
}

function getScoreColor(score: number): string {
  if (score >= 8000) return "bg-na-online";
  if (score >= 6000) return "bg-na-warn";
  return "bg-na-offline";
}

export function ScoreBar({ score, showLabel = false }: ScoreBarProps) {
  const clampedScore = Math.max(0, Math.min(10000, score));
  const widthPercent = (clampedScore / 10000) * 100;

  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 bg-na-border-faint rounded-full flex-1 min-w-[60px]">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500",
            getScoreColor(clampedScore)
          )}
          style={{ width: `${widthPercent}%` }}
        />
      </div>
      {showLabel && (
        <span className="text-xs font-mono text-na-text-secondary whitespace-nowrap">
          {formatBps(clampedScore)}
        </span>
      )}
    </div>
  );
}
