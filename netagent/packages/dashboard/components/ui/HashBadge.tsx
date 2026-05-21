"use client";

import React, { useState, useCallback } from "react";
import { Copy, ExternalLink, Check } from "lucide-react";
import { cn, truncateHash } from "@/lib/utils";

interface HashBadgeProps {
  hash: string;
  type?: "tx" | "address";
  explorerUrl?: string;
}

export function HashBadge({
  hash,
  type = "address",
  explorerUrl,
}: HashBadgeProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      navigator.clipboard.writeText(hash).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      });
    },
    [hash]
  );

  const displayHash = truncateHash(hash);

  const content = (
    <span
      className={cn(
        "inline-flex items-center gap-1",
        "bg-na-surface border border-na-border-faint rounded px-1.5 py-0.5",
        "hover:border-na-border-strong transition-colors duration-100",
        "cursor-default select-none"
      )}
    >
      <span className="font-mono text-xs text-na-text-code">
        {displayHash}
      </span>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center justify-center w-[10px] h-[10px] text-na-text-muted hover:text-na-text-secondary transition-colors"
        aria-label="Copy hash"
      >
        {copied ? (
          <Check className="w-[10px] h-[10px] text-na-online" />
        ) : (
          <Copy className="w-[10px] h-[10px]" />
        )}
      </button>
      {copied && (
        <span className="text-[10px] text-na-online font-mono leading-none">
          Copied!
        </span>
      )}
      {explorerUrl && (
        <a
          href={explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center w-[10px] h-[10px] text-na-text-muted hover:text-na-accent-bright transition-colors"
          aria-label={`View ${type} on explorer`}
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink className="w-[10px] h-[10px]" />
        </a>
      )}
    </span>
  );

  // If there's an explorer URL, wrap the whole badge in a link
  if (explorerUrl) {
    return (
      <a
        href={explorerUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="no-underline hover:no-underline"
      >
        {content}
      </a>
    );
  }

  return content;
}
