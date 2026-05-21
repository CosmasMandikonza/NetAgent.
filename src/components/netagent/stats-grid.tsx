'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { NetworkStats } from '@/lib/netagent-store';
import {
  Activity,
  Server,
  Zap,
  TrendingUp,
  DollarSign,
  CheckCircle2,
} from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  accentColor: string;
  trend?: string;
  className?: string;
}

function StatCard({ label, value, icon, accentColor, trend, className }: StatCardProps) {
  return (
    <div
      className={cn(
        'bg-[#16161C] border border-[#262636] rounded-lg p-4 transition-all duration-150 hover:border-[#363650]',
        className
      )}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-[#8080A0] uppercase tracking-wider">
          {label}
        </span>
        <div
          className="w-8 h-8 rounded-md flex items-center justify-center"
          style={{ backgroundColor: `${accentColor}15`, color: accentColor }}
        >
          {icon}
        </div>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold text-[#F0F0F6] tabular-nums">{value}</span>
        {trend && (
          <span className="text-xs font-medium text-[#10B981]">{trend}</span>
        )}
      </div>
    </div>
  );
}

interface NetworkStatsGridProps {
  stats: NetworkStats;
  className?: string;
}

export function NetworkStatsGrid({ stats, className }: NetworkStatsGridProps) {
  return (
    <div className={cn('grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3', className)}>
      <StatCard
        label="Total Services"
        value={stats.totalServices}
        icon={<Server className="w-4 h-4" />}
        accentColor="#22D3EE"
      />
      <StatCard
        label="Online"
        value={stats.onlineServices}
        icon={<CheckCircle2 className="w-4 h-4" />}
        accentColor="#10B981"
        trend={`${Math.round((stats.onlineServices / Math.max(stats.totalServices, 1)) * 100)}%`}
      />
      <StatCard
        label="Probes (24h)"
        value={stats.totalProbes24h.toLocaleString()}
        icon={<Activity className="w-4 h-4" />}
        accentColor="#8B5CF6"
      />
      <StatCard
        label="Avg Latency"
        value={`${stats.avgLatency}ms`}
        icon={<Zap className="w-4 h-4" />}
        accentColor="#F59E0B"
      />
      <StatCard
        label="Revenue"
        value={`${stats.totalRevenue}`}
        icon={<DollarSign className="w-4 h-4" />}
        accentColor="#A8E6CF"
      />
      <StatCard
        label="Success Rate"
        value={`${stats.successRate}%`}
        icon={<TrendingUp className="w-4 h-4" />}
        accentColor="#10B981"
      />
    </div>
  );
}
