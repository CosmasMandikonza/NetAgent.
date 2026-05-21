import { create } from 'zustand';

// Types
export type ServiceStatus = 'online' | 'warn' | 'offline' | 'pending';
export type ProbeEventStatus = 'SUCCESS' | 'FAILED' | 'PROBING';

export interface Service {
  id: string;
  name: string;
  endpoint: string;
  pricePerCall: string;
  category: string;
  owner: string;
  active: boolean;
  status: ServiceStatus;
  reputation: {
    totalProbes: number;
    successCount: number;
    avgLatency: number;
    score: number;
  };
}

export interface ProbeEvent {
  id: string;
  timestamp: Date;
  serviceName: string;
  latencyMs: number | null;
  status: ProbeEventStatus;
  amount: string | null;
  txHash: string | null;
}

export interface NetworkStats {
  totalServices: number;
  onlineServices: number;
  totalProbes24h: number;
  avgLatency: number;
  totalRevenue: string;
  successRate: number;
}

export interface DashboardState {
  services: Service[];
  probeFeed: ProbeEvent[];
  networkStats: NetworkStats;
  selectedService: Service | null;
  isLoading: boolean;
  error: string | null;

  setServices: (services: Service[]) => void;
  addProbeEvent: (event: ProbeEvent) => void;
  setNetworkStats: (stats: NetworkStats) => void;
  selectService: (service: Service | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  clearProbeFeed: () => void;
}

export const useNetAgentStore = create<DashboardState>((set) => ({
  services: [],
  probeFeed: [],
  networkStats: {
    totalServices: 0,
    onlineServices: 0,
    totalProbes24h: 0,
    avgLatency: 0,
    totalRevenue: '0',
    successRate: 0,
  },
  selectedService: null,
  isLoading: false,
  error: null,

  setServices: (services) => set({ services }),
  addProbeEvent: (event) =>
    set((state) => ({
      probeFeed: [event, ...state.probeFeed].slice(0, 200),
    })),
  setNetworkStats: (networkStats) => set({ networkStats }),
  selectService: (selectedService) => set({ selectedService }),
  setLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error }),
  clearProbeFeed: () => set({ probeFeed: [] }),
}));
