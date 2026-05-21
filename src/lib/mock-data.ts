import { Service, ProbeEvent, NetworkStats, ServiceStatus, ProbeEventStatus } from './netagent-store';

// Mock services for demo
const SERVICE_NAMES = [
  'data-extract-v2',
  'fact-check-ai',
  'sentiment-engine',
  'price-oracle',
  'identity-verify',
  'doc-summarizer',
  'image-classify',
  'translation-hub',
  'compliance-scanner',
  'risk-assessor',
];

const CATEGORIES = ['data', 'ai', 'oracle', 'identity', 'compliance'];
const STATUSES: ServiceStatus[] = ['online', 'online', 'online', 'warn', 'offline', 'online', 'pending', 'online', 'online', 'online'];

function randomHex(length: number): string {
  const chars = '0123456789abcdef';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

function randomAddress(): string {
  return `0x${randomHex(40)}`;
}

function randomTxHash(): string {
  return `0x${randomHex(64)}`;
}

export function generateMockServices(): Service[] {
  return SERVICE_NAMES.map((name, i) => {
    const totalProbes = Math.floor(Math.random() * 500) + 50;
    const successCount = Math.floor(totalProbes * (0.7 + Math.random() * 0.28));
    const avgLatency = Math.floor(Math.random() * 400) + 50;
    const score = Math.round((successCount / totalProbes) * 100 - avgLatency / 10);

    return {
      id: `${i + 1}`,
      name,
      endpoint: `https://api.netagent.ai/${name}`,
      pricePerCall: `${(Math.random() * 0.005 + 0.0005).toFixed(6)}`,
      category: CATEGORIES[i % CATEGORIES.length],
      owner: randomAddress(),
      active: STATUSES[i] !== 'offline',
      status: STATUSES[i],
      reputation: {
        totalProbes,
        successCount,
        avgLatency,
        score,
      },
    };
  });
}

export function generateMockProbeEvent(services: Service[]): ProbeEvent {
  const service = services[Math.floor(Math.random() * services.length)];
  const statuses: ProbeEventStatus[] = ['SUCCESS', 'SUCCESS', 'SUCCESS', 'FAILED', 'PROBING'];
  const status = statuses[Math.floor(Math.random() * statuses.length)];

  return {
    id: `probe-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date(),
    serviceName: service.name,
    latencyMs: status === 'PROBING' ? null : Math.floor(Math.random() * 500) + 20,
    status,
    amount: status === 'SUCCESS' ? service.pricePerCall : status === 'FAILED' ? null : null,
    txHash: status === 'PROBING' ? null : `${randomTxHash().slice(0, 10)}...${randomTxHash().slice(-6)}`,
  };
}

export function generateMockNetworkStats(services: Service[]): NetworkStats {
  const onlineServices = services.filter((s) => s.status === 'online').length;
  const totalProbes = services.reduce((acc, s) => acc + s.reputation.totalProbes, 0);
  const avgLatency = Math.round(
    services.reduce((acc, s) => acc + s.reputation.avgLatency, 0) / services.length
  );
  const successCount = services.reduce((acc, s) => acc + s.reputation.successCount, 0);
  const successRate = Math.round((successCount / totalProbes) * 10000) / 100;
  const totalRevenue = services
    .reduce((acc, s) => acc + parseFloat(s.pricePerCall) * s.reputation.successCount, 0)
    .toFixed(4);

  return {
    totalServices: services.length,
    onlineServices,
    totalProbes24h: totalProbes,
    avgLatency,
    totalRevenue,
    successRate,
  };
}

// Latency history for charts (last 24 data points)
export function generateLatencyHistory(): { time: string; latency: number }[] {
  const now = new Date();
  return Array.from({ length: 24 }, (_, i) => {
    const time = new Date(now.getTime() - (23 - i) * 3600000);
    return {
      time: `${time.getHours().toString().padStart(2, '0')}:00`,
      latency: Math.floor(Math.random() * 300) + 80,
    };
  });
}

// Success rate history for charts
export function generateSuccessRateHistory(): { time: string; rate: number }[] {
  const now = new Date();
  return Array.from({ length: 24 }, (_, i) => {
    const time = new Date(now.getTime() - (23 - i) * 3600000);
    return {
      time: `${time.getHours().toString().padStart(2, '0')}:00`,
      rate: Math.floor(Math.random() * 15 + 85),
    };
  });
}

// Revenue history for charts
export function generateRevenueHistory(): { time: string; revenue: number }[] {
  const now = new Date();
  let cumulative = 0;
  return Array.from({ length: 24 }, (_, i) => {
    const time = new Date(now.getTime() - (23 - i) * 3600000);
    cumulative += Math.random() * 0.5 + 0.1;
    return {
      time: `${time.getHours().toString().padStart(2, '0')}:00`,
      revenue: Math.round(cumulative * 1000) / 1000,
    };
  });
}
