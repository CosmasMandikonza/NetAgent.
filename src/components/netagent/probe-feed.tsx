'use client';

import React, { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { ProbeEvent, ProbeEventStatus } from '@/lib/netagent-store';

interface ProbeFeedProps {
  events: ProbeEvent[];
  className?: string;
  maxHeight?: string;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function ProbeFeedLine({ event }: { event: ProbeEvent }) {
  const timeColor = '#404060';
  const dotColors: Record<ProbeEventStatus, string> = {
    SUCCESS: '#10B981',
    FAILED: '#F43F5E',
    PROBING: '#8B5CF6',
  };
  const serviceNameColor: Record<ProbeEventStatus, string> = {
    SUCCESS: '#F0F0F6',
    FAILED: '#F43F5E',
    PROBING: '#8080A0',
  };
  const latencyColor: Record<ProbeEventStatus, string> = {
    SUCCESS: '#22D3EE',
    FAILED: '#8080A0',
    PROBING: '#8B5CF6',
  };

  const dotColor = dotColors[event.status];
  const svcColor = serviceNameColor[event.status];
  const latColor = latencyColor[event.status];

  return (
    <div className="font-mono text-xs leading-relaxed flex items-center gap-2 py-0.5 animate-fade-in">
      <span style={{ color: timeColor }}>[{formatTime(event.timestamp)}]</span>
      <span
        className={cn(
          'inline-block w-2 h-2 rounded-full shrink-0',
          event.status === 'PROBING' && 'animate-pulse-ring'
        )}
        style={{ backgroundColor: dotColor }}
      />
      <span className="font-medium min-w-[140px]" style={{ color: svcColor }}>
        {event.serviceName}
      </span>
      {event.status === 'PROBING' ? (
        <span style={{ color: '#8B5CF6' }}>...</span>
      ) : (
        <>
          <span className="min-w-[60px] text-right tabular-nums" style={{ color: latColor }}>
            {event.latencyMs}ms
          </span>
          <span
            className="min-w-[50px] text-center"
            style={{
              color:
                event.status === 'SUCCESS' ? '#10B981' : '#F43F5E',
            }}
          >
            {event.status}
          </span>
          {event.amount ? (
            <span className="min-w-[80px]" style={{ color: '#A8E6CF' }}>
              {event.amount} KXUSD
            </span>
          ) : (
            <span className="min-w-[80px]" style={{ color: '#404060' }}>
              —
            </span>
          )}
          {event.txHash ? (
            <span className="min-w-[100px]" style={{ color: '#404060' }}>
              {event.txHash}
            </span>
          ) : null}
        </>
      )}
    </div>
  );
}

export function ProbeFeed({ events, className, maxHeight = '400px' }: ProbeFeedProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [events.length]);

  return (
    <div
      ref={containerRef}
      className={cn('overflow-y-auto na-scrollbar', className)}
      style={{ maxHeight }}
    >
      {events.length === 0 ? (
        <div className="flex items-center justify-center py-12 text-[#404060] font-mono text-xs">
          Waiting for probe events...
        </div>
      ) : (
        <div className="space-y-0">
          {events.map((event) => (
            <ProbeFeedLine key={event.id} event={event} />
          ))}
        </div>
      )}
    </div>
  );
}
