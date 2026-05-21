'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { Service } from '@/lib/netagent-store';
import { StatusDot, StatusBadge } from './status-dot';
import { X, ExternalLink, Copy, CheckCircle2, AlertTriangle, Clock, Hash } from 'lucide-react';
import { useState } from 'react';

interface ServiceDetailPanelProps {
  service: Service;
  onClose: () => void;
  className?: string;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API not available
    }
  };

  return (
    <button
      onClick={handleCopy}
      className="p-1 rounded hover:bg-[#1E1E28] transition-colors duration-150 text-[#404060] hover:text-[#8080A0]"
      title="Copy to clipboard"
    >
      {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

function InfoRow({ label, value, mono = false, color }: { label: string; value: string; mono?: boolean; color?: string }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-[#1A1A24] last:border-0">
      <span className="text-xs text-[#8080A0]">{label}</span>
      <span
        className={cn('text-sm', mono && 'font-mono')}
        style={{ color: color || '#F0F0F6' }}
      >
        {value}
      </span>
    </div>
  );
}

export function ServiceDetailPanel({ service, onClose, className }: ServiceDetailPanelProps) {
  const successRate =
    service.reputation.totalProbes > 0
      ? Math.round((service.reputation.successCount / service.reputation.totalProbes) * 100 * 100) / 100
      : 0;

  return (
    <div
      className={cn(
        'bg-[#16161C] border border-[#262636] rounded-lg animate-slide-in',
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-[#1A1A24]">
        <div className="flex items-center gap-3">
          <StatusDot status={service.status} size={10} />
          <div>
            <h3 className="text-base font-semibold text-[#F0F0F6]">{service.name}</h3>
            <span className="text-xs font-mono text-[#404060]">{service.category}</span>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-md hover:bg-[#1E1E28] transition-colors duration-150 text-[#404060] hover:text-[#8080A0]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Status */}
      <div className="p-4 border-b border-[#1A1A24]">
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#8080A0] uppercase tracking-wider">Status</span>
          <StatusBadge status={service.status} />
        </div>
      </div>

      {/* Service Info */}
      <div className="p-4 border-b border-[#1A1A24]">
        <h4 className="text-xs text-[#404060] uppercase tracking-wider mb-2">Service Info</h4>
        <InfoRow label="Endpoint" value={service.endpoint} mono color="#A8E6CF" />
        <div className="flex items-center justify-between py-2 border-b border-[#1A1A24]">
          <span className="text-xs text-[#8080A0]">Owner</span>
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-mono text-[#A8E6CF]">
              {service.owner.slice(0, 8)}...{service.owner.slice(-6)}
            </span>
            <CopyButton text={service.owner} />
          </div>
        </div>
        <InfoRow label="Price/Call" value={`${service.pricePerCall} KXUSD`} mono color="#22D3EE" />
        <InfoRow label="Active" value={service.active ? 'Yes' : 'No'} color={service.active ? '#10B981' : '#F43F5E'} />
      </div>

      {/* Reputation */}
      <div className="p-4">
        <h4 className="text-xs text-[#404060] uppercase tracking-wider mb-2">Reputation</h4>
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-[#0B0B0D] rounded-md p-3">
            <div className="flex items-center gap-1.5 mb-1">
              <Hash className="w-3 h-3 text-[#8B5CF6]" />
              <span className="text-[10px] text-[#404060] uppercase">Total Probes</span>
            </div>
            <span className="text-lg font-semibold text-[#F0F0F6] font-mono tabular-nums">
              {service.reputation.totalProbes}
            </span>
          </div>
          <div className="bg-[#0B0B0D] rounded-md p-3">
            <div className="flex items-center gap-1.5 mb-1">
              <CheckCircle2 className="w-3 h-3 text-[#10B981]" />
              <span className="text-[10px] text-[#404060] uppercase">Successes</span>
            </div>
            <span className="text-lg font-semibold text-[#10B981] font-mono tabular-nums">
              {service.reputation.successCount}
            </span>
          </div>
          <div className="bg-[#0B0B0D] rounded-md p-3">
            <div className="flex items-center gap-1.5 mb-1">
              <Clock className="w-3 h-3 text-[#F59E0B]" />
              <span className="text-[10px] text-[#404060] uppercase">Avg Latency</span>
            </div>
            <span className="text-lg font-semibold text-[#F59E0B] font-mono tabular-nums">
              {service.reputation.avgLatency}ms
            </span>
          </div>
          <div className="bg-[#0B0B0D] rounded-md p-3">
            <div className="flex items-center gap-1.5 mb-1">
              <AlertTriangle className="w-3 h-3 text-[#22D3EE]" />
              <span className="text-[10px] text-[#404060] uppercase">Score</span>
            </div>
            <span
              className="text-lg font-semibold font-mono tabular-nums"
              style={{
                color:
                  service.reputation.score >= 80
                    ? '#10B981'
                    : service.reputation.score >= 50
                    ? '#F59E0B'
                    : '#F43F5E',
              }}
            >
              {service.reputation.score}
            </span>
          </div>
        </div>

        {/* Success Rate Bar */}
        <div className="mt-3 bg-[#0B0B0D] rounded-md p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] text-[#404060] uppercase">Success Rate</span>
            <span className="text-xs font-mono text-[#10B981]">{successRate}%</span>
          </div>
          <div className="h-2 bg-[#1A1A24] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${successRate}%`,
                backgroundColor:
                  successRate >= 95 ? '#10B981' : successRate >= 80 ? '#F59E0B' : '#F43F5E',
              }}
            />
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="p-4 border-t border-[#1A1A24] flex gap-2">
        <button className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-[#0891B2] border border-[#22D3EE]/30 text-[#F0F0F6] rounded-md text-sm font-medium hover:bg-[#0E7490] hover:border-[#22D3EE]/60 transition-all duration-150">
          <ExternalLink className="w-3.5 h-3.5" />
          Probe Now
        </button>
        <button className="flex items-center justify-center gap-2 px-3 py-2 bg-transparent border border-[#262636] text-[#8080A0] rounded-md text-sm hover:bg-[#1E1E28] hover:text-[#F0F0F6] hover:border-[#363650] transition-all duration-150">
          View on Explorer
        </button>
      </div>
    </div>
  );
}
