"use client";

import React, { useRef, useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  useServiceScores,
  useNetworkStats,
  useServiceHistories,
  getTxExplorerUrl,
  type ServiceScore,
} from "@/lib/contractReader";
import { useProbeEvents, type ProbeEvent } from "@/lib/probeFeed";
import { MetricCard } from "@/components/ui/MetricCard";
import { ScoreBar } from "@/components/ui/ScoreBar";
import { StatusDot } from "@/components/ui/StatusDot";
import { HashBadge } from "@/components/ui/HashBadge";
import {
  cn,
  formatLatency,
  formatRelativeTime,
} from "@/lib/utils";
import {
  Zap,
  ShieldCheck,
  Activity,
  CheckCircle,
} from "lucide-react";
import {
  LineChart,
  Line,
  ResponsiveContainer,
  YAxis,
} from "recharts";

// ─── Helpers ────────────────────────────────────────────────────

/** Format a timestamp to HH:MM:SS */
function formatTime(ts: number): string {
  const d = new Date(ts > 1e12 ? ts : ts * 1000);
  return d.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** Latency color class */
function latencyColor(ms: number): string {
  if (ms < 500) return "text-na-online";
  if (ms < 2000) return "text-na-warn";
  return "text-na-offline";
}

/** Derive display status from service health + score */
function serviceStatus(
  svc: ServiceScore
): "online" | "warn" | "offline" {
  if (svc.isHealthy && svc.compositeScore >= 8000) return "online";
  if (svc.isHealthy && svc.compositeScore >= 5000) return "warn";
  return "offline";
}

/** Compute trend direction from sparkline data */
type Trend = "up" | "down" | "flat";
function computeTrend(points: number[]): Trend {
  if (points.length < 4) return "flat";
  const firstHalf = points.slice(0, Math.floor(points.length / 2));
  const secondHalf = points.slice(Math.floor(points.length / 2));
  const avgFirst = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
  const avgSecond = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
  const diff = avgSecond - avgFirst;
  const threshold = avgFirst * 0.02; // 2% threshold for "flat"
  if (diff > threshold) return "up";
  if (diff < -threshold) return "down";
  return "flat";
}

/** Trend line color — uses CSS custom properties for design system consistency */
function trendColor(trend: Trend): string {
  if (trend === "up") return "rgb(var(--na-online-rgb))";
  if (trend === "down") return "rgb(var(--na-offline-rgb))";
  return "rgb(var(--na-warn-rgb))";
}

// ─── Skeleton Components ────────────────────────────────────────

function SkeletonRow() {
  return (
    <div className="flex items-center gap-3 py-1.5 px-1 animate-pulse">
      <span className="w-16 h-3 bg-na-border-faint rounded-sm" />
      <span className="w-3 h-3 bg-na-border-faint rounded-full" />
      <span className="w-28 h-3 bg-na-border-faint rounded-sm" />
      <span className="w-12 h-3 bg-na-border-faint rounded-sm" />
      <span className="w-8 h-3 bg-na-border-faint rounded-sm" />
      <span className="w-20 h-3 bg-na-border-faint rounded-sm" />
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="bg-na-surface border border-na-border-default rounded-sm p-3 space-y-2">
      <div className="flex items-center gap-2">
        <span className="w-4 h-4 bg-na-border-faint rounded-full animate-pulse" />
        <span className="w-20 h-4 bg-na-border-faint rounded-sm animate-pulse" />
        <span className="w-14 h-3 bg-na-border-faint rounded-sm animate-pulse ml-auto" />
      </div>
      <div className="h-1.5 bg-na-border-faint rounded-full w-full animate-pulse" />
      <div className="flex gap-4">
        <span className="w-12 h-3 bg-na-border-faint rounded-sm animate-pulse" />
        <span className="w-12 h-3 bg-na-border-faint rounded-sm animate-pulse" />
        <span className="w-16 h-3 bg-na-border-faint rounded-sm animate-pulse" />
      </div>
    </div>
  );
}

// ─── ProbeEventRow ──────────────────────────────────────────────

interface ProbeEventRowProps {
  event: ProbeEvent;
  isNew?: boolean;
  serviceNameMap: Map<string, string>;
}

function ProbeEventRow({ event, isNew, serviceNameMap }: ProbeEventRowProps) {
  const name =
    serviceNameMap.get(event.serviceAddress) ||
    event.serviceName ||
    event.serviceAddress.slice(0, 8) + "...";

  const explorerUrl = event.txHash
    ? getTxExplorerUrl(event.txHash)
    : undefined;

  return (
    <div
      className={cn(
        "flex items-center gap-3 py-0.5 px-1 font-mono text-[11px] leading-relaxed",
        "hover:bg-na-subtle rounded-sm transition-colors",
        isNew && "animate-slide-in",
        !event.success && "bg-na-offline/[0.04]"
      )}
    >
      <span className="text-na-text-muted w-16 shrink-0 tabular-nums">
        {formatTime(event.timestamp)}
      </span>
      <StatusDot
        status={event.success ? "online" : "offline"}
        size="sm"
      />
      <span className="text-na-text-primary w-28 shrink-0 truncate">
        {name}
      </span>
      <span className={cn(latencyColor(event.latencyMs), "w-12 shrink-0 tabular-nums")}>
        {event.latencyMs}ms
      </span>
      <span className="text-na-text-muted w-8 shrink-0 tabular-nums">
        {/* Cost in KXUSD — probe events don't carry amount; show quality bps abbreviated */}
        {(event.qualityBps / 100).toFixed(0)}
      </span>
      <HashBadge
        hash={event.txRef}
        type="tx"
        explorerUrl={explorerUrl}
      />
    </div>
  );
}

// ─── ProbeEventFeed ─────────────────────────────────────────────

interface ProbeEventFeedProps {
  events: ProbeEvent[];
  isConnected: boolean;
  serviceNameMap: Map<string, string>;
  isLoading: boolean;
}

function ProbeEventFeed({
  events,
  isConnected,
  serviceNameMap,
  isLoading,
}: ProbeEventFeedProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isAutoScroll, setIsAutoScroll] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const prevLengthRef = useRef(events.length);

  // Auto-scroll to bottom when new events arrive (unless user scrolled up)
  useEffect(() => {
    if (isAutoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }

    // Count new events that came in while user was scrolled up
    if (!isAutoScroll && events.length > prevLengthRef.current) {
      setPendingCount((c) => c + (events.length - prevLengthRef.current));
    }
    prevLengthRef.current = events.length;
  }, [events.length, isAutoScroll]);

  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const wasAutoScroll = distFromBottom < 50;
    setIsAutoScroll(wasAutoScroll);
    if (wasAutoScroll) {
      setPendingCount(0);
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
      setIsAutoScroll(true);
      setPendingCount(0);
    }
  }, []);

  return (
    <section className="flex flex-col min-h-0">
      {/* Title row */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm text-na-text-secondary font-medium">
            Probe Feed
          </h2>
          <StatusDot status={isConnected ? "online" : "offline"} size="sm" />
          <span
            className={cn(
              "text-[10px] font-mono",
              isConnected ? "text-na-online" : "text-na-text-muted"
            )}
          >
            live
          </span>
        </div>
        <span className="bg-na-surface border border-na-border-default rounded-sm px-2 py-0.5 text-[10px] font-mono text-na-text-muted">
          {events.length} in buffer
        </span>
      </div>

      {/* Feed container */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className={cn(
          "h-96 overflow-y-auto",
          "bg-na-base border border-na-border-faint rounded-sm",
          "p-2 relative"
        )}
      >
        {isLoading && events.length === 0 ? (
          // Skeleton rows while loading
          <div className="space-y-1">
            {[0, 1, 2].map((i) => (
              <SkeletonRow key={i} />
            ))}
          </div>
        ) : events.length === 0 ? (
          // Empty state
          <div className="flex flex-col items-center justify-center h-full gap-2">
            <StatusDot status="pending" size="md" />
            <p className="text-xs text-na-text-muted">
              Waiting for probe events...
            </p>
          </div>
        ) : (
          // Event rows
          <div className="space-y-0.5">
            {events.map((event, idx) => (
              <ProbeEventRow
                key={`${event.txRef}-${event.timestamp}-${idx}`}
                event={event}
                isNew={idx === 0}
                serviceNameMap={serviceNameMap}
              />
            ))}
          </div>
        )}
      </div>

      {/* "N new events" floating button */}
      {pendingCount > 0 && (
        <button
          type="button"
          onClick={scrollToBottom}
          className={cn(
            "absolute bottom-4 left-1/2 -translate-x-1/2",
            "bg-na-overlay border border-na-border-default rounded-sm px-3 py-1",
            "text-xs font-mono text-na-accent-bright",
            "hover:bg-na-subtle transition-colors z-10",
            "animate-slide-up"
          )}
        >
          ↓ {pendingCount} new event{pendingCount !== 1 ? "s" : ""}
        </button>
      )}
    </section>
  );
}

// ─── ServiceHealthCard ──────────────────────────────────────────

interface ServiceHealthCardProps {
  svc: ServiceScore;
  index: number;
  onClick: () => void;
}

function ServiceHealthCard({ svc, index, onClick }: ServiceHealthCardProps) {
  const status = serviceStatus(svc);

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full text-left bg-na-surface border border-na-border-default rounded-sm p-3",
        "hover:border-na-border-strong transition-colors duration-100",
        "animate-fade-in"
      )}
      style={{ animationDelay: `${index * 50}ms` }}
    >
      {/* Top row: StatusDot + name + category badge */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <StatusDot status={status} size="md" />
          <span className="text-sm font-medium text-na-text-primary truncate">
            {svc.name}
          </span>
        </div>
        <span className="bg-na-accent-dim text-na-accent-bright rounded-sm px-1.5 text-xs font-mono flex-shrink-0">
          {svc.category}
        </span>
      </div>

      {/* ScoreBar + score value */}
      <div className="mb-2">
        <ScoreBar score={svc.compositeScore} showLabel />
      </div>

      {/* Bottom row: probes + avg latency + last probe */}
      <div className="flex items-center gap-3 text-xs text-na-text-muted font-mono">
        <span>{svc.totalProbes} probes</span>
        <span>avg {formatLatency(svc.avgLatency)}</span>
        <span>last probe {formatRelativeTime(svc.lastProbeTime)}</span>
      </div>
    </button>
  );
}

// ─── ServiceHealthGrid ──────────────────────────────────────────

interface ServiceHealthGridProps {
  services: ServiceScore[];
  isLoading: boolean;
  onServiceClick: (address: string) => void;
}

function ServiceHealthGrid({
  services,
  isLoading,
  onServiceClick,
}: ServiceHealthGridProps) {
  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-medium text-na-text-primary">
            Monitored Services
          </h2>
          <StatusDot status="online" size="sm" />
          <span className="text-na-accent-bright text-xs font-mono">LIVE</span>
        </div>
        <span className="text-[10px] font-mono text-na-text-muted">
          {services.filter((s) => s.isHealthy).length}/{services.length} healthy
        </span>
      </div>

      {isLoading && services.length === 0 ? (
        <div className="grid grid-cols-1 gap-2">
          {[0, 1, 2].map((i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : services.length === 0 ? (
        <div className="bg-na-surface border border-na-border-default rounded-sm p-6 text-center">
          <p className="text-xs text-na-text-muted">
            No services registered. Deploy the contract and register services to see data.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2">
          {services.map((svc, idx) => (
            <ServiceHealthCard
              key={svc.address}
              svc={svc}
              index={idx}
              onClick={() => onServiceClick(svc.address)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

// ─── ActivitySparklines ─────────────────────────────────────────

interface SparklineServiceData {
  name: string;
  address: string;
  score: number;
  points: { idx: number; value: number }[];
  trend: Trend;
  delta: number | null;
}

interface ActivitySparklinesProps {
  services: ServiceScore[];
  histories: Map<string, { qualityBps: number; timestamp: number }[]>;
  isLoading: boolean;
}

function ActivitySparklines({
  services,
  histories,
  isLoading,
}: ActivitySparklinesProps) {
  const sparkData = useMemo<SparklineServiceData[]>(() => {
    return services.map((svc) => {
      const raw = histories.get(svc.address) ?? [];
      // Take last 24 probe points, use qualityBps as the sparkline value
      const last24 = raw.slice(-24);
      const points = last24.map((p, i) => ({
        idx: i,
        value: p.qualityBps,
      }));
      const trend = computeTrend(points.map((p) => p.value));

      // Compute delta: compare last probe score to 24th-from-last
      let delta: number | null = null;
      if (points.length >= 2) {
        const first = points[0].value;
        const last = points[points.length - 1].value;
        if (first > 0) {
          delta = ((last - first) / first) * 100;
        }
      }

      return {
        name: svc.name,
        address: svc.address,
        score: svc.compositeScore,
        points,
        trend,
        delta,
      };
    });
  }, [services, histories]);

  if (isLoading && sparkData.length === 0) {
    return (
      <section>
        <h2 className="text-sm font-medium text-na-text-primary mb-3">
          Activity Sparklines
        </h2>
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="bg-na-surface border border-na-border-faint p-2 rounded-sm h-[80px] animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  if (sparkData.length === 0) return null;

  return (
    <section>
      <h2 className="text-sm font-medium text-na-text-primary mb-3">
        Activity Sparklines
      </h2>
      <div className="space-y-2">
        {sparkData.map((s) => (
          <div
            key={s.address}
            className="bg-na-surface border border-na-border-faint p-2 rounded-sm"
          >
            <div style={{ height: 50, width: "100%" }}>
              {s.points.length >= 2 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={s.points}>
                    <YAxis domain={["dataMin - 200", "dataMax + 200"]} hide />
                    <Line
                      type="monotone"
                      dataKey="value"
                      stroke={trendColor(s.trend)}
                      strokeWidth={1.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full">
                  <span className="text-[10px] font-mono text-na-text-muted">
                    Insufficient data
                  </span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between mt-1">
              <span className="text-xs text-na-text-secondary truncate">
                {s.name}
              </span>
              {s.delta !== null && (
                <span
                  className={cn(
                    "text-[10px] font-mono",
                    s.delta >= 0 ? "text-na-online" : "text-na-offline"
                  )}
                >
                  {s.delta >= 0 ? "+" : ""}
                  {s.delta.toFixed(1)}% today
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── Live Network Page ──────────────────────────────────────────

export default function LiveNetworkPage() {
  const router = useRouter();
  const { data: servicesData, isLoading: servicesLoading } = useServiceScores();
  const { data: stats, isLoading: statsLoading } = useNetworkStats();
  const { events, isConnected } = useProbeEvents();

  const services = servicesData?.services ?? [];

  // Fetch sparkline histories for all services
  const addresses = useMemo(() => services.map((s) => s.address), [services]);
  const { data: historiesRaw } = useServiceHistories(addresses);

  // Cast histories to the expected type for sparklines
  const histories = useMemo(() => {
    if (!historiesRaw) return new Map<string, { qualityBps: number; timestamp: number }[]>();
    // The raw type is Map<string, ProbeResult[]>, we need to extract qualityBps + timestamp
    const map = new Map<string, { qualityBps: number; timestamp: number }[]>();
    historiesRaw.forEach((probeResults, addr) => {
      map.set(
        addr,
        (probeResults ?? []).map((p) => ({
          qualityBps: p.qualityBps,
          timestamp: p.timestamp,
        }))
      );
    });
    return map;
  }, [historiesRaw]);

  // Build serviceNameMap for ProbeEventFeed
  const serviceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    services.forEach((s) => map.set(s.address, s.name));
    return map;
  }, [services]);

  // Navigate to registry page with service anchor
  const handleServiceClick = useCallback(
    (address: string) => {
      router.push(`/registry#${address}`);
    },
    [router]
  );

  // Compute probe rate from events in last 5 minutes
  const probeRate = useMemo(() => {
    const fiveMinAgo = Date.now() - 5 * 60 * 1000;
    const recentEvents = events.filter(
      (e) => (e.timestamp > 1e12 ? e.timestamp : e.timestamp * 1000) > fiveMinAgo
    );
    return recentEvents.length;
  }, [events]);

  // Delta: compare events in last 5 min vs previous 5 min
  const probeRateDelta = useMemo(() => {
    const now = Date.now();
    const last5 = events.filter(
      (e) => (e.timestamp > 1e12 ? e.timestamp : e.timestamp * 1000) > now - 5 * 60 * 1000
    ).length;
    const prev5 = events.filter((e) => {
      const ts = e.timestamp > 1e12 ? e.timestamp : e.timestamp * 1000;
      return ts > now - 10 * 60 * 1000 && ts <= now - 5 * 60 * 1000;
    }).length;
    if (prev5 === 0) return undefined;
    return ((last5 - prev5) / prev5) * 100;
  }, [events]);

  return (
    <div className="animate-fade-in h-full flex flex-col lg:flex-row gap-4">
      {/* ── Left Column (60%): ProbeEventFeed + ServiceHealthGrid ── */}
      <div className="flex flex-col gap-4 lg:w-[60%] min-w-0 min-h-0">
        <div className="flex-1 min-h-0 relative">
          <ProbeEventFeed
            events={events}
            isConnected={isConnected}
            serviceNameMap={serviceNameMap}
            isLoading={servicesLoading && events.length === 0}
          />
        </div>
        <ServiceHealthGrid
          services={services}
          isLoading={servicesLoading}
          onServiceClick={handleServiceClick}
        />
      </div>

      {/* ── Right Column (40%): NetworkStats + ActivitySparklines ── */}
      <div className="flex flex-col gap-4 lg:w-[40%] min-w-0">
        {/* SECTION 1: Network Stats Row */}
        <div className="grid grid-cols-2 gap-2">
          <MetricCard
            label="PROBE RATE"
            value={probeRate}
            unit="/min"
            icon={Zap}
            delta={probeRateDelta}
            status={probeRate > 0 ? "good" : "warn"}
          />
          <MetricCard
            label="RELIABILITY"
            value={stats ? stats.avgNetworkReliability.toFixed(1) : "—"}
            unit="%"
            icon={ShieldCheck}
            status={
              stats
                ? stats.avgNetworkReliability > 80
                  ? "good"
                  : stats.avgNetworkReliability > 50
                    ? "warn"
                    : "bad"
                : undefined
            }
          />
          <MetricCard
            label="TOTAL PROBES"
            value={(stats?.totalProbes ?? 0).toLocaleString()}
            icon={Activity}
            status="good"
          />
          <MetricCard
            label="HEALTHY SERVICES"
            value={
              stats
                ? `${stats.healthyServices}/${stats.totalServices}`
                : "—"
            }
            icon={CheckCircle}
            status={
              stats
                ? stats.totalServices > 0 &&
                  stats.healthyServices / stats.totalServices > 0.7
                  ? "good"
                  : "warn"
                : undefined
            }
          />
        </div>

        {/* SECTION 4: Activity Sparklines */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <ActivitySparklines
            services={services}
            histories={histories}
            isLoading={servicesLoading}
          />
        </div>
      </div>
    </div>
  );
}
