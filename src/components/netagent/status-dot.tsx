'use client';

import React from 'react';
import { cn } from '@/lib/utils';

type StatusType = 'online' | 'warn' | 'offline' | 'pending';

interface StatusDotProps {
  status: StatusType;
  size?: number;
  showRing?: boolean;
  className?: string;
}

const STATUS_COLORS: Record<StatusType, { inner: string; ring: string; ringColor: string }> = {
  online: {
    inner: '#10B981',
    ring: 'rgba(16,185,129,0.4)',
    ringColor: 'rgba(16,185,129,0.4)',
  },
  warn: {
    inner: '#F59E0B',
    ring: 'rgba(245,158,11,0.4)',
    ringColor: 'rgba(245,158,11,0.4)',
  },
  offline: {
    inner: '#F43F5E',
    ring: 'transparent',
    ringColor: 'transparent',
  },
  pending: {
    inner: '#8B5CF6',
    ring: 'rgba(139,92,246,0.4)',
    ringColor: 'rgba(139,92,246,0.4)',
  },
};

const STATUS_LABELS: Record<StatusType, string> = {
  online: 'Online',
  warn: 'Degraded',
  offline: 'Offline',
  pending: 'Probing',
};

export function StatusDot({ status, size = 8, showRing = true, className }: StatusDotProps) {
  const colors = STATUS_COLORS[status];
  const ringSize = size * 2;
  const shouldAnimate = (status === 'online' || status === 'pending') && showRing;

  return (
    <span className={cn('relative inline-flex items-center justify-center', className)} title={STATUS_LABELS[status]}>
      {shouldAnimate && (
        <span
          className="absolute rounded-full animate-pulse-ring"
          style={{
            width: ringSize,
            height: ringSize,
            backgroundColor: colors.ringColor,
            animationDuration: status === 'pending' ? '1s' : '2s',
          }}
        />
      )}
      <span
        className="relative rounded-full"
        style={{
          width: size,
          height: size,
          backgroundColor: colors.inner,
        }}
      />
    </span>
  );
}

export function StatusBadge({ status, className }: { status: StatusType; className?: string }) {
  const colors = STATUS_COLORS[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium',
        className
      )}
      style={{
        backgroundColor: `${colors.inner}15`,
        color: colors.inner,
        border: `1px solid ${colors.inner}30`,
      }}
    >
      <StatusDot status={status} size={6} showRing={false} />
      {STATUS_LABELS[status]}
    </span>
  );
}

export { STATUS_COLORS, STATUS_LABELS };
