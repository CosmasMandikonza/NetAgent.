"use client";

import { useState, useEffect, useRef, useCallback } from "react";

// ─── Types ──────────────────────────────────────────────────────

export interface ProbeEvent {
  serviceName: string;
  serviceAddress: string;
  success: boolean;
  latencyMs: number;
  qualityBps: number;
  txRef: string;
  txHash: string | null;
  blockNumber: number | null;
  timestamp: number;
}

interface ConnectedEvent {
  type: "connected";
  timestamp: number;
}

type SSEEventData = ProbeEvent | ConnectedEvent;

// ─── Configuration ──────────────────────────────────────────────

const REGISTRY_URL =
  typeof window !== "undefined"
    ? process.env.NEXT_PUBLIC_REGISTRY_URL || "http://localhost:3003"
    : "http://localhost:3003";

const MAX_EVENTS = 50;
const INITIAL_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30_000;

// ─── Hook ───────────────────────────────────────────────────────

/**
 * Subscribes to the registry's SSE probe-feed endpoint.
 * Maintains a rolling buffer of the last 50 events.
 * Reconnects automatically with exponential backoff on disconnect.
 */
export function useProbeEvents(): {
  events: ProbeEvent[];
  isConnected: boolean;
} {
  const [events, setEvents] = useState<ProbeEvent[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const backoffRef = useRef(INITIAL_BACKOFF_MS);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const mountedRef = useRef(true);

  const connect = useCallback(() => {
    // Clean up any existing connection
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }

    if (!mountedRef.current) return;

    const es = new EventSource(`${REGISTRY_URL}/api/probe-feed`);
    eventSourceRef.current = es;

    es.onopen = () => {
      if (!mountedRef.current) return;
      setIsConnected(true);
      backoffRef.current = INITIAL_BACKOFF_MS; // reset backoff on success
    };

    es.onmessage = (e) => {
      if (!mountedRef.current) return;

      try {
        const data: SSEEventData = JSON.parse(e.data);

        // Ignore connection confirmation events
        if ("type" in data && data.type === "connected") {
          return;
        }

        const probeEvent = data as ProbeEvent;

        // Look up service name from event data — the registry sends serviceAddress
        // We may need to resolve the name from our cache, but the SSE format
        // includes enough info to display
        setEvents((prev) => {
          const next = [probeEvent, ...prev];
          return next.slice(0, MAX_EVENTS);
        });
      } catch (err) {
        console.error("[probeFeed] Failed to parse SSE data:", err);
      }
    };

    es.onerror = () => {
      if (!mountedRef.current) return;

      setIsConnected(false);
      es.close();
      eventSourceRef.current = null;

      // Exponential backoff reconnection
      const delay = backoffRef.current;
      backoffRef.current = Math.min(backoffRef.current * 2, MAX_BACKOFF_MS);

      console.warn(
        `[probeFeed] SSE disconnected, reconnecting in ${delay}ms...`
      );

      reconnectTimerRef.current = setTimeout(() => {
        if (mountedRef.current) {
          connect();
        }
      }, delay);
    };
  }, []);

  // Connect on mount, disconnect on unmount
  useEffect(() => {
    mountedRef.current = true;
    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [connect]);

  return { events, isConnected };
}
