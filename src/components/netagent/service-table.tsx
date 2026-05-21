'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { Service, ServiceStatus } from '@/lib/netagent-store';
import { StatusDot, StatusBadge } from './status-dot';

interface ServiceTableProps {
  services: Service[];
  selectedService: Service | null;
  onSelectService: (service: Service) => void;
  className?: string;
}

function ScoreBar({ score, className }: { score: number; className?: string }) {
  const clampedScore = Math.max(0, Math.min(100, score));
  const barColor =
    clampedScore >= 80 ? '#10B981' : clampedScore >= 50 ? '#F59E0B' : '#F43F5E';

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="flex-1 h-1.5 bg-[#1A1A24] rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${clampedScore}%`,
            backgroundColor: barColor,
          }}
        />
      </div>
      <span className="text-xs font-mono tabular-nums text-[#8080A0] w-8 text-right">
        {score}
      </span>
    </div>
  );
}

export function ServiceTable({
  services,
  selectedService,
  onSelectService,
  className,
}: ServiceTableProps) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full">
        <thead>
          <tr className="border-b border-[#1A1A24]">
            <th className="text-left text-xs font-medium text-[#404060] py-3 px-4">Status</th>
            <th className="text-left text-xs font-medium text-[#404060] py-3 px-4">Service</th>
            <th className="text-left text-xs font-medium text-[#404060] py-3 px-4">Category</th>
            <th className="text-left text-xs font-medium text-[#404060] py-3 px-4">Latency</th>
            <th className="text-left text-xs font-medium text-[#404060] py-3 px-4">Success Rate</th>
            <th className="text-left text-xs font-medium text-[#404060] py-3 px-4">Score</th>
            <th className="text-left text-xs font-medium text-[#404060] py-3 px-4">Price</th>
          </tr>
        </thead>
        <tbody>
          {services.map((service) => {
            const isSelected = selectedService?.id === service.id;
            const successRate =
              service.reputation.totalProbes > 0
                ? Math.round(
                    (service.reputation.successCount / service.reputation.totalProbes) * 100
                  )
                : 0;

            return (
              <tr
                key={service.id}
                onClick={() => onSelectService(service)}
                className={cn(
                  'border-b border-[#1A1A24] cursor-pointer transition-colors duration-150',
                  isSelected
                    ? 'bg-[#1E1E28]'
                    : 'hover:bg-[#1E1E28]/50'
                )}
              >
                <td className="py-3 px-4">
                  <StatusDot status={service.status} />
                </td>
                <td className="py-3 px-4">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium text-[#F0F0F6]">
                      {service.name}
                    </span>
                    <span className="text-xs font-mono text-[#404060]">
                      {service.owner.slice(0, 6)}...{service.owner.slice(-4)}
                    </span>
                  </div>
                </td>
                <td className="py-3 px-4">
                  <span className="text-xs text-[#8080A0] uppercase tracking-wider">
                    {service.category}
                  </span>
                </td>
                <td className="py-3 px-4">
                  <span className="text-sm font-mono tabular-nums text-[#22D3EE]">
                    {service.reputation.avgLatency}ms
                  </span>
                </td>
                <td className="py-3 px-4">
                  <span
                    className={cn(
                      'text-sm font-mono tabular-nums',
                      successRate >= 95
                        ? 'text-[#10B981]'
                        : successRate >= 80
                        ? 'text-[#F59E0B]'
                        : 'text-[#F43F5E]'
                    )}
                  >
                    {successRate}%
                  </span>
                </td>
                <td className="py-3 px-4 w-32">
                  <ScoreBar score={service.reputation.score} />
                </td>
                <td className="py-3 px-4">
                  <span className="text-sm font-mono text-[#A8E6CF]">
                    {service.pricePerCall}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
