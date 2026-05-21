'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Blocks,
  ChevronRight,
  CircleDot,
  Clock,
  Cpu,
  Database,
  Eye,
  Filter,
  Flame,
  Globe2,
  Hexagon,
  Layers,
  Link2,
  Pause,
  Play,
  Radio,
  Search,
  Server,
  Shield,
  Signal,
  TrendingDown,
  TrendingUp,
  XCircle,
  Zap,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────

type ServiceStatus = 'online' | 'warn' | 'offline' | 'pending';
type ProbeResult = 'SUCCESS' | 'FAILED' | 'TIMEOUT';

interface Service {
  id: string;
  name: string;
  status: ServiceStatus;
  category: string;
  latency: number;
  score: number;
  uptime: number;
  endpoint: string;
  lastProbe: string;
  probeCount: number;
}

interface ProbeEvent {
  id: string;
  timestamp: Date;
  service: string;
  result: ProbeResult;
  latency: number;
  region: string;
}

interface OnChainTx {
  id: string;
  hash: string;
  type: string;
  from: string;
  to: string;
  amount: string;
  block: number;
  time: string;
}

// ─── Status Config ───────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<ServiceStatus, { color: string; bg: string; label: string; icon: React.ElementType }> = {
  online: { color: '#10B981', bg: 'rgba(16,185,129,0.12)', label: 'Online', icon: Signal },
  warn: { color: '#F59E0B', bg: 'rgba(245,158,11,0.12)', label: 'Degraded', icon: AlertTriangle },
  offline: { color: '#F43F5E', bg: 'rgba(244,63,94,0.12)', label: 'Offline', icon: XCircle },
  pending: { color: '#8B5CF6', bg: 'rgba(139,92,246,0.12)', label: 'Pending', icon: Clock },
};

const CATEGORY_CONFIG: Record<string, { color: string; icon: React.ElementType }> = {
  data: { color: '#22D3EE', icon: Database },
  ai: { color: '#8B5CF6', icon: Cpu },
  oracle: { color: '#F59E0B', icon: Eye },
  identity: { color: '#10B981', icon: Shield },
  compliance: { color: '#F43F5E', icon: Layers },
};

// ─── Mock Data ───────────────────────────────────────────────────────────────

const INITIAL_SERVICES: Service[] = [
  { id: 'svc-01', name: 'data-extract-v2', status: 'online', category: 'data', latency: 98, score: 97, uptime: 99.98, endpoint: '/api/v2/extract', lastProbe: '2s ago', probeCount: 12483 },
  { id: 'svc-02', name: 'fact-check-ai', status: 'online', category: 'ai', latency: 234, score: 94, uptime: 99.91, endpoint: '/api/v1/factcheck', lastProbe: '1s ago', probeCount: 8921 },
  { id: 'svc-03', name: 'sentiment-engine', status: 'online', category: 'ai', latency: 187, score: 96, uptime: 99.95, endpoint: '/api/v2/sentiment', lastProbe: '3s ago', probeCount: 10342 },
  { id: 'svc-04', name: 'price-oracle', status: 'online', category: 'oracle', latency: 45, score: 99, uptime: 99.99, endpoint: '/api/v1/price', lastProbe: '1s ago', probeCount: 28910 },
  { id: 'svc-05', name: 'identity-verify', status: 'warn', category: 'identity', latency: 892, score: 72, uptime: 97.34, endpoint: '/api/v1/verify', lastProbe: '5s ago', probeCount: 5623 },
  { id: 'svc-06', name: 'doc-summarizer', status: 'online', category: 'ai', latency: 312, score: 91, uptime: 99.82, endpoint: '/api/v1/summarize', lastProbe: '2s ago', probeCount: 7234 },
  { id: 'svc-07', name: 'image-classify', status: 'offline', category: 'ai', latency: 0, score: 0, uptime: 94.12, endpoint: '/api/v1/classify', lastProbe: '45s ago', probeCount: 3456 },
  { id: 'svc-08', name: 'translation-hub', status: 'online', category: 'data', latency: 156, score: 95, uptime: 99.87, endpoint: '/api/v2/translate', lastProbe: '3s ago', probeCount: 9876 },
  { id: 'svc-09', name: 'compliance-scanner', status: 'online', category: 'compliance', latency: 267, score: 93, uptime: 99.76, endpoint: '/api/v1/scan', lastProbe: '4s ago', probeCount: 4532 },
  { id: 'svc-10', name: 'risk-assessor', status: 'pending', category: 'compliance', latency: 0, score: 0, uptime: 0, endpoint: '/api/v1/assess', lastProbe: '—', probeCount: 0 },
];

const REGIONS = ['us-east-1', 'eu-west-2', 'ap-south-1', 'us-west-2', 'eu-central-1'];

const SERVICE_NAMES = INITIAL_SERVICES.map(s => s.name);

const INITIAL_PROBES: ProbeEvent[] = [
  { id: 'p-001', timestamp: new Date(Date.now() - 12000), service: 'price-oracle', result: 'SUCCESS', latency: 42, region: 'us-east-1' },
  { id: 'p-002', timestamp: new Date(Date.now() - 10000), service: 'data-extract-v2', result: 'SUCCESS', latency: 101, region: 'eu-west-2' },
  { id: 'p-003', timestamp: new Date(Date.now() - 8000), service: 'sentiment-engine', result: 'SUCCESS', latency: 189, region: 'ap-south-1' },
  { id: 'p-004', timestamp: new Date(Date.now() - 6000), service: 'identity-verify', result: 'FAILED', latency: 901, region: 'us-west-2' },
  { id: 'p-005', timestamp: new Date(Date.now() - 4000), service: 'fact-check-ai', result: 'SUCCESS', latency: 228, region: 'eu-central-1' },
  { id: 'p-006', timestamp: new Date(Date.now() - 2000), service: 'translation-hub', result: 'SUCCESS', latency: 144, region: 'us-east-1' },
];

const INITIAL_TXS: OnChainTx[] = [
  { id: 'tx-01', hash: '0x7a3f…e2c1', type: 'Reputation Update', from: '0xAb4C…3dE2', to: '0x9F8e…1aB3', amount: '+2.4 REP', block: 1894231, time: '12s ago' },
  { id: 'tx-02', hash: '0xb1e8…4f7a', type: 'x402 Payment', from: '0xAb4C…3dE2', to: '0x5C2d…8eF1', amount: '0.05 KXUSD', block: 1894229, time: '28s ago' },
  { id: 'tx-03', hash: '0x9c2d…1a5e', type: 'Probe Submission', from: '0xD7e1…6bA4', to: '0x9F8e…1aB3', amount: '3 probes', block: 1894227, time: '45s ago' },
  { id: 'tx-04', hash: '0x4f6a…8d3c', type: 'Reputation Update', from: '0x2B9f…7cD5', to: '0x9F8e…1aB3', amount: '+1.8 REP', block: 1894225, time: '1m ago' },
  { id: 'tx-05', hash: '0xe3b7…2f9d', type: 'x402 Payment', from: '0x5C2d…8eF1', to: '0xAb4C…3dE2', amount: '0.12 KXUSD', block: 1894223, time: '1m ago' },
];

// ─── Utility ─────────────────────────────────────────────────────────────────

let probeCounter = 7;
let txCounter = 6;

function generateProbe(): ProbeEvent {
  const svc = SERVICE_NAMES[Math.floor(Math.random() * SERVICE_NAMES.length)];
  const svcData = INITIAL_SERVICES.find(s => s.name === svc)!;
  let result: ProbeResult = 'SUCCESS';
  let latency = Math.floor(Math.random() * 200) + 50;
  if (svcData.status === 'offline') { result = 'TIMEOUT'; latency = 0; }
  else if (svcData.status === 'warn' && Math.random() > 0.4) { result = 'FAILED'; latency = Math.floor(Math.random() * 800) + 400; }
  else if (Math.random() > 0.92) { result = 'FAILED'; latency = Math.floor(Math.random() * 500) + 300; }
  return {
    id: `p-${String(probeCounter++).padStart(3, '0')}`,
    timestamp: new Date(),
    service: svc,
    result,
    latency,
    region: REGIONS[Math.floor(Math.random() * REGIONS.length)],
  };
}

function generateTx(): OnChainTx {
  const types = ['Reputation Update', 'x402 Payment', 'Probe Submission'];
  const type = types[Math.floor(Math.random() * types.length)];
  const addrs = ['0xAb4C…3dE2', '0x9F8e…1aB3', '0x5C2d…8eF1', '0xD7e1…6bA4', '0x2B9f…7cD5'];
  let amount = '';
  if (type === 'Reputation Update') amount = `+${(Math.random() * 3 + 0.5).toFixed(1)} REP`;
  else if (type === 'x402 Payment') amount = `${(Math.random() * 0.2 + 0.01).toFixed(3)} KXUSD`;
  else amount = `${Math.floor(Math.random() * 5 + 1)} probes`;
  const hashChar = '0123456789abcdef';
  const h = () => hashChar[Math.floor(Math.random() * 16)];
  return {
    id: `tx-${String(txCounter++).padStart(2, '0')}`,
    hash: `0x${h()}${h()}${h()}${h()}…${h()}${h()}${h()}${h()}`,
    type,
    from: addrs[Math.floor(Math.random() * addrs.length)],
    to: addrs[Math.floor(Math.random() * addrs.length)],
    amount,
    block: 1894231 + txCounter,
    time: 'just now',
  };
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// ─── Sub-Components (inline) ─────────────────────────────────────────────────

function StatusDot({ status, size = 8 }: { status: ServiceStatus; size?: number }) {
  const c = STATUS_CONFIG[status];
  return (
    <span className="relative flex items-center justify-center" style={{ width: size + 8, height: size + 8 }}>
      {status === 'online' && (
        <span
          className="absolute animate-ping rounded-full opacity-40"
          style={{ width: size + 4, height: size + 4, backgroundColor: c.color }}
        />
      )}
      <span className="relative rounded-full" style={{ width: size, height: size, backgroundColor: c.color }} />
    </span>
  );
}

function StatCard({ icon: Icon, label, value, sub, trend, trendUp }: {
  icon: React.ElementType; label: string; value: string; sub?: string; trend?: string; trendUp?: boolean;
}) {
  return (
    <div className="rounded-xl border border-[#262636] bg-[#16161C] p-4 sm:p-5 transition-all duration-200 hover:border-[#363650] hover:bg-[#1C1C25]">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#164E63]">
            <Icon className="h-4.5 w-4.5 text-[#22D3EE]" />
          </div>
          <span className="text-xs font-medium text-[#8080A0] uppercase tracking-wider">{label}</span>
        </div>
        {trend && (
          <div className={`flex items-center gap-1 text-xs font-medium ${trendUp ? 'text-[#10B981]' : 'text-[#F43F5E]'}`}>
            {trendUp ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {trend}
          </div>
        )}
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-2xl sm:text-3xl font-bold text-[#F0F0F6] tracking-tight">{value}</span>
        {sub && <span className="text-xs text-[#404060]">{sub}</span>}
      </div>
    </div>
  );
}

function ServiceRow({ svc, selected, onClick }: { svc: Service; selected: boolean; onClick: () => void }) {
  const catCfg = CATEGORY_CONFIG[svc.category];
  const statusCfg = STATUS_CONFIG[svc.status];
  const CatIcon = catCfg.icon;
  return (
    <button
      onClick={onClick}
      className={`w-full text-left flex items-center gap-3 sm:gap-4 px-3 sm:px-4 py-3 transition-all duration-150 border-l-2 ${
        selected
          ? 'bg-[#1C1C25] border-l-[#22D3EE]'
          : 'bg-transparent border-l-transparent hover:bg-[#111116] hover:border-l-[#262636]'
      }`}
    >
      <StatusDot status={svc.status} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[#F0F0F6] truncate font-[family-name:var(--font-jetbrains-mono)]">{svc.name}</span>
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider"
            style={{ backgroundColor: `${catCfg.color}15`, color: catCfg.color }}
          >
            <CatIcon className="h-2.5 w-2.5" />
            {svc.category}
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
            style={{ backgroundColor: statusCfg.bg, color: statusCfg.color }}
          >
            {statusCfg.label}
          </span>
        </div>
      </div>
      <div className="hidden sm:flex items-center gap-6 text-xs text-[#8080A0]">
        <div className="w-16 text-right">
          <span className={svc.latency > 500 ? 'text-[#F59E0B]' : svc.latency === 0 ? 'text-[#404060]' : 'text-[#8080A0]'}>
            {svc.latency > 0 ? `${svc.latency}ms` : '—'}
          </span>
        </div>
        <div className="w-12 text-right">
          <span className={
            svc.score >= 95 ? 'text-[#10B981]' :
            svc.score >= 80 ? 'text-[#F59E0B]' :
            svc.score > 0 ? 'text-[#F43F5E]' : 'text-[#404060]'
          }>
            {svc.score > 0 ? svc.score : '—'}
          </span>
        </div>
        <div className="w-16 text-right">{svc.uptime > 0 ? `${svc.uptime}%` : '—'}</div>
      </div>
      <ChevronRight className="h-4 w-4 text-[#404060] flex-shrink-0" />
    </button>
  );
}

function ServiceDetail({ svc }: { svc: Service }) {
  const catCfg = CATEGORY_CONFIG[svc.category];
  const statusCfg = STATUS_CONFIG[svc.status];
  const CatIcon = catCfg.icon;
  return (
    <div className="animate-[fade-in_0.15s_ease-out] rounded-xl border border-[#262636] bg-[#16161C] p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <StatusDot status={svc.status} size={10} />
          <h3 className="text-lg font-bold text-[#F0F0F6] font-[family-name:var(--font-jetbrains-mono)]">{svc.name}</h3>
        </div>
        <span
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold"
          style={{ backgroundColor: statusCfg.bg, color: statusCfg.color }}
        >
          {statusCfg.label}
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[
          { label: 'Endpoint', value: svc.endpoint, color: '#A8E6CF' },
          { label: 'Latency', value: svc.latency > 0 ? `${svc.latency}ms` : '—', color: svc.latency > 500 ? '#F59E0B' : '#F0F0F6' },
          { label: 'Score', value: svc.score > 0 ? `${svc.score}/100` : '—', color: svc.score >= 95 ? '#10B981' : svc.score >= 80 ? '#F59E0B' : '#F0F0F6' },
          { label: 'Uptime', value: svc.uptime > 0 ? `${svc.uptime}%` : '—', color: '#22D3EE' },
        ].map(item => (
          <div key={item.label} className="rounded-lg bg-[#111116] border border-[#1A1A24] p-3">
            <span className="text-[10px] uppercase tracking-wider text-[#404060]">{item.label}</span>
            <p className="text-sm font-semibold mt-1 font-[family-name:var(--font-jetbrains-mono)]" style={{ color: item.color }}>{item.value}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 text-xs text-[#8080A0]">
        <span className="inline-flex items-center gap-1" style={{ color: catCfg.color }}>
          <CatIcon className="h-3 w-3" /> {svc.category}
        </span>
        <span className="text-[#262636]">|</span>
        <span>Total Probes: <b className="text-[#F0F0F6]">{svc.probeCount.toLocaleString()}</b></span>
        <span className="text-[#262636]">|</span>
        <span>Last Probe: <b className="text-[#F0F0F6]">{svc.lastProbe}</b></span>
      </div>
    </div>
  );
}

function ProbeEventRow({ event }: { event: ProbeEvent }) {
  const isSuccess = event.result === 'SUCCESS';
  const isTimeout = event.result === 'TIMEOUT';
  return (
    <div className="flex items-center gap-3 px-3 py-2 text-xs border-b border-[#1A1A24] last:border-b-0 hover:bg-[#111116] transition-colors">
      <span className="text-[#404060] w-16 flex-shrink-0 font-[family-name:var(--font-jetbrains-mono)]">{formatTime(event.timestamp)}</span>
      <span
        className={`w-2 h-2 rounded-full flex-shrink-0 ${isSuccess ? 'bg-[#10B981]' : isTimeout ? 'bg-[#8B5CF6]' : 'bg-[#F43F5E]'}`}
      />
      <span className="text-[#A8E6CF] font-[family-name:var(--font-jetbrains-mono)] truncate flex-1">{event.service}</span>
      <span className={`font-semibold ${isSuccess ? 'text-[#10B981]' : isTimeout ? 'text-[#8B5CF6]' : 'text-[#F43F5E]'}`}>
        {event.result}
      </span>
      <span className={`w-14 text-right ${event.latency > 500 ? 'text-[#F59E0B]' : 'text-[#8080A0]'} font-[family-name:var(--font-jetbrains-mono)]`}>
        {event.latency > 0 ? `${event.latency}ms` : '—'}
      </span>
      <span className="text-[#404060] w-20 text-right hidden sm:block">{event.region}</span>
    </div>
  );
}

// ─── Main Dashboard ──────────────────────────────────────────────────────────

export default function NetAgentDashboard() {
  // State
  const [services, setServices] = useState<Service[]>(INITIAL_SERVICES);
  const [probes, setProbes] = useState<ProbeEvent[]>(INITIAL_PROBES);
  const [txs, setTxs] = useState<OnChainTx[]>(INITIAL_TXS);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ServiceStatus | 'all'>('all');
  const [probePaused, setProbePaused] = useState(false);
  const [probeRate, setProbeRate] = useState(47);
  const [avgLatency, setAvgLatency] = useState(142);
  const probeFeedRef = useRef<HTMLDivElement>(null);

  // Computed stats
  const totalServices = services.length;
  const onlineCount = services.filter(s => s.status === 'online').length;
  const successRate = useMemo(() => {
    const recent = probes.slice(0, 30);
    if (recent.length === 0) return 96.4;
    const successes = recent.filter(p => p.result === 'SUCCESS').length;
    return parseFloat(((successes / recent.length) * 100).toFixed(1));
  }, [probes]);

  // Filtered services
  const filteredServices = useMemo(() => {
    if (statusFilter === 'all') return services;
    return services.filter(s => s.status === statusFilter);
  }, [services, statusFilter]);

  // Selected service
  const selectedService = useMemo(
    () => services.find(s => s.id === selectedServiceId) ?? null,
    [services, selectedServiceId]
  );

  // Auto-scroll probe feed
  useEffect(() => {
    if (!probePaused && probeFeedRef.current) {
      probeFeedRef.current.scrollTop = probeFeedRef.current.scrollHeight;
    }
  }, [probes, probePaused]);

  // Probe generation interval
  useEffect(() => {
    if (probePaused) return;
    const interval = setInterval(() => {
      const newProbe = generateProbe();
      setProbes(prev => [newProbe, ...prev].slice(0, 80));
      setProbeRate(prev => Math.max(30, Math.min(65, prev + (Math.random() > 0.5 ? 1 : -1))));
      setAvgLatency(prev => Math.max(60, Math.min(300, prev + Math.floor((Math.random() - 0.5) * 12))));
    }, 1500 + Math.random() * 1500);
    return () => clearInterval(interval);
  }, [probePaused]);

  // Tx generation interval
  useEffect(() => {
    const interval = setInterval(() => {
      const newTx = generateTx();
      setTxs(prev => [newTx, ...prev].slice(0, 20));
    }, 5000 + Math.random() * 5000);
    return () => clearInterval(interval);
  }, []);

  // Simulate service fluctuations
  useEffect(() => {
    const interval = setInterval(() => {
      setServices(prev =>
        prev.map(svc => {
          if (svc.status === 'offline' || svc.status === 'pending') return svc;
          const latencyDelta = Math.floor((Math.random() - 0.5) * 30);
          const newLatency = Math.max(20, svc.latency + latencyDelta);
          const scoreDelta = latencyDelta > 15 ? -1 : latencyDelta < -10 ? 1 : 0;
          const newScore = Math.max(0, Math.min(100, svc.score + scoreDelta));
          return { ...svc, latency: newLatency, score: newScore, lastProbe: '1s ago' };
        })
      );
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  const handleServiceClick = useCallback((id: string) => {
    setSelectedServiceId(prev => (prev === id ? null : id));
  }, []);

  const filterPills: { key: ServiceStatus | 'all'; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: services.length },
    { key: 'online', label: 'Online', count: services.filter(s => s.status === 'online').length },
    { key: 'warn', label: 'Warn', count: services.filter(s => s.status === 'warn').length },
    { key: 'offline', label: 'Offline', count: services.filter(s => s.status === 'offline').length },
    { key: 'pending', label: 'Pending', count: services.filter(s => s.status === 'pending').length },
  ];

  return (
    <div className="min-h-screen bg-[#0B0B0D] text-[#F0F0F6]">
      {/* ─── Header ─── */}
      <header className="sticky top-0 z-50 border-b border-[#1A1A24] bg-[#0B0B0D]/90 backdrop-blur-xl">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Left: Logo + Title */}
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#164E63] border border-[#22D3EE33]">
              <Hexagon className="h-4 w-4 text-[#22D3EE]" />
            </div>
            <span className="text-base font-bold tracking-tight text-[#F0F0F6]">
              Net<span className="text-[#22D3EE]">Agent</span>
            </span>
            {/* Live Indicator */}
            <div className="flex items-center gap-1.5 ml-2 rounded-full bg-[#10B98112] px-2.5 py-0.5">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10B981]" />
              </span>
              <span className="text-[10px] font-semibold text-[#10B981] uppercase tracking-wider">Live</span>
            </div>
          </div>

          {/* Right: Network stats pills */}
          <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto">
            <div className="flex items-center gap-1.5 rounded-lg bg-[#16161C] border border-[#262636] px-2.5 py-1.5">
              <Blocks className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span className="text-[11px] font-medium text-[#8080A0] hidden sm:inline">Block</span>
              <span className="text-[11px] font-bold text-[#F0F0F6] font-[family-name:var(--font-jetbrains-mono)]">1,894,231</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-[#16161C] border border-[#262636] px-2.5 py-1.5">
              <Zap className="h-3.5 w-3.5 text-[#10B981]" />
              <span className="text-[11px] font-medium text-[#8080A0] hidden sm:inline">Peers</span>
              <span className="text-[11px] font-bold text-[#F0F0F6] font-[family-name:var(--font-jetbrains-mono)]">42</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-[#16161C] border border-[#262636] px-2.5 py-1.5">
              <Globe2 className="h-3.5 w-3.5 text-[#8B5CF6]" />
              <span className="text-[11px] font-medium text-[#8080A0] hidden sm:inline">Network</span>
              <span className="text-[11px] font-bold text-[#A8E6CF]">Kite AI</span>
            </div>
          </div>
        </div>
      </header>

      {/* ─── Main Content ─── */}
      <main className="mx-auto max-w-[1440px] px-4 sm:px-6 py-5 space-y-5">
        {/* ─── Stats Grid ─── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard icon={Server} label="Total Services" value={String(totalServices)} sub={`${onlineCount} active`} trend="+2" trendUp={true} />
          <StatCard icon={Radio} label="Probe Rate" value={`${probeRate}`} sub="/min" trend="+8%" trendUp={true} />
          <StatCard icon={Clock} label="Avg Latency" value={`${avgLatency}`} sub="ms" trend="-3.2%" trendUp={true} />
          <StatCard icon={BarChart3} label="Success Rate" value={`${successRate}%`} sub="last 30 probes" trend="+0.4%" trendUp={true} />
        </div>

        {/* ─── Main Grid: Services + Side Panels ─── */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-5">
          {/* ─── Left Column: Services ─── */}
          <div className="xl:col-span-2 space-y-4">
            {/* Services Panel */}
            <div className="rounded-xl border border-[#262636] bg-[#111116] overflow-hidden">
              {/* Services Header */}
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#1A1A24]">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[#22D3EE]" />
                  <h2 className="text-sm font-bold text-[#F0F0F6]">Registered Services</h2>
                  <span className="text-[10px] text-[#404060] font-[family-name:var(--font-jetbrains-mono)]">{services.length}</span>
                </div>
                {/* Filter Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {filterPills.map(pill => (
                    <button
                      key={pill.key}
                      onClick={() => setStatusFilter(pill.key)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold uppercase tracking-wider transition-all ${
                        statusFilter === pill.key
                          ? 'bg-[#22D3EE15] text-[#22D3EE] border border-[#22D3EE33]'
                          : 'bg-[#16161C] text-[#8080A0] border border-[#262636] hover:text-[#F0F0F6] hover:border-[#363650]'
                      }`}
                    >
                      {pill.label}
                      <span className="font-[family-name:var(--font-jetbrains-mono)]">{pill.count}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Table Header */}
              <div className="hidden sm:flex items-center gap-4 px-4 py-2 text-[10px] uppercase tracking-wider text-[#404060] border-b border-[#1A1A24] bg-[#0B0B0D]">
                <span className="w-5" />
                <span className="flex-1">Service</span>
                <span className="w-16 text-right">Latency</span>
                <span className="w-12 text-right">Score</span>
                <span className="w-16 text-right">Uptime</span>
                <span className="w-4" />
              </div>

              {/* Service Rows */}
              <div className="max-h-[420px] overflow-y-auto divide-y divide-[#1A1A24]">
                {filteredServices.length === 0 && (
                  <div className="flex items-center justify-center py-12 text-sm text-[#404060]">
                    No services match this filter
                  </div>
                )}
                {filteredServices.map(svc => (
                  <ServiceRow key={svc.id} svc={svc} selected={selectedServiceId === svc.id} onClick={() => handleServiceClick(svc.id)} />
                ))}
              </div>
            </div>

            {/* Service Detail */}
            {selectedService && <ServiceDetail svc={selectedService} />}
          </div>

          {/* ─── Right Column: Side Panels ─── */}
          <div className="space-y-4 sm:space-y-5">
            {/* ─── Live Probe Feed ─── */}
            <div className="rounded-xl border border-[#262636] bg-[#111116] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#1A1A24]">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[#22D3EE]" />
                  <h2 className="text-sm font-bold text-[#F0F0F6]">Probe Feed</h2>
                  <span className="relative flex h-2 w-2">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${probePaused ? 'bg-[#404060]' : 'bg-[#22D3EE]'} opacity-60`} />
                    <span className={`relative inline-flex rounded-full h-2 w-2 ${probePaused ? 'bg-[#404060]' : 'bg-[#22D3EE]'}`} />
                  </span>
                </div>
                <button
                  onClick={() => setProbePaused(prev => !prev)}
                  className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider bg-[#16161C] border border-[#262636] text-[#8080A0] hover:text-[#F0F0F6] hover:border-[#363650] transition-all"
                >
                  {probePaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                  {probePaused ? 'Resume' : 'Pause'}
                </button>
              </div>
              <div ref={probeFeedRef} className="max-h-72 overflow-y-auto">
                {probes.map(event => (
                  <ProbeEventRow key={event.id} event={event} />
                ))}
              </div>
            </div>

            {/* ─── x402 Payment Status ─── */}
            <div className="rounded-xl border border-[#262636] bg-[#111116] overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3 border-b border-[#1A1A24]">
                <Link2 className="h-4 w-4 text-[#22D3EE]" />
                <h2 className="text-sm font-bold text-[#F0F0F6]">x402 Payment Status</h2>
              </div>
              <div className="p-4 space-y-3">
                {/* Facilitator */}
                <div className="flex items-center justify-between rounded-lg bg-[#0B0B0D] border border-[#1A1A24] p-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#164E63]">
                      <Flame className="h-3.5 w-3.5 text-[#22D3EE]" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#404060]">Facilitator</p>
                      <p className="text-xs font-semibold text-[#F0F0F6] font-[family-name:var(--font-jetbrains-mono)]">0xAb4C…3dE2</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#10B98112] px-2 py-0.5 text-[10px] font-semibold text-[#10B981]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                    Active
                  </span>
                </div>

                {/* KXUSD Token */}
                <div className="flex items-center justify-between rounded-lg bg-[#0B0B0D] border border-[#1A1A24] p-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#8B5CF620]">
                      <CircleDot className="h-3.5 w-3.5 text-[#8B5CF6]" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#404060]">KXUSD Token</p>
                      <p className="text-xs font-semibold text-[#F0F0F6] font-[family-name:var(--font-jetbrains-mono)]">0x9F8e…1aB3</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#A8E6CF] font-[family-name:var(--font-jetbrains-mono)]">1,247.50</span>
                </div>

                {/* EIP-3009 */}
                <div className="flex items-center justify-between rounded-lg bg-[#0B0B0D] border border-[#1A1A24] p-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F59E0B15]">
                      <Shield className="h-3.5 w-3.5 text-[#F59E0B]" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#404060]">EIP-3009</p>
                      <p className="text-xs font-semibold text-[#F0F0F6]">Transfer With Auth</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#10B98112] px-2 py-0.5 text-[10px] font-semibold text-[#10B981]">
                    Enabled
                  </span>
                </div>

                {/* Gas Price */}
                <div className="flex items-center justify-between rounded-lg bg-[#0B0B0D] border border-[#1A1A24] p-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#10B98112]">
                      <Zap className="h-3.5 w-3.5 text-[#10B981]" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#404060]">Gas Price</p>
                      <p className="text-xs font-semibold text-[#F0F0F6]">Network Fee</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#A8E6CF] font-[family-name:var(--font-jetbrains-mono)]">0.002 KXUSD</span>
                </div>
              </div>
            </div>

            {/* ─── On-Chain Activity ─── */}
            <div className="rounded-xl border border-[#262636] bg-[#111116] overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3 border-b border-[#1A1A24]">
                <Blocks className="h-4 w-4 text-[#22D3EE]" />
                <h2 className="text-sm font-bold text-[#F0F0F6]">On-Chain Activity</h2>
              </div>
              <div className="max-h-64 overflow-y-auto">
                {txs.map(tx => (
                  <div key={tx.id} className="flex items-start gap-3 px-4 py-2.5 border-b border-[#1A1A24] last:border-b-0 hover:bg-[#0B0B0D] transition-colors">
                    <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[#164E63] mt-0.5 flex-shrink-0">
                      {tx.type === 'x402 Payment' ? (
                        <Link2 className="h-3 w-3 text-[#22D3EE]" />
                      ) : tx.type === 'Reputation Update' ? (
                        <BarChart3 className="h-3 w-3 text-[#10B981]" />
                      ) : (
                        <Radio className="h-3 w-3 text-[#8B5CF6]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-[#F0F0F6]">{tx.type}</span>
                        <span className="text-[10px] text-[#404060]">{tx.time}</span>
                      </div>
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className="text-[10px] text-[#8080A0] font-[family-name:var(--font-jetbrains-mono)] truncate">{tx.hash}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[10px]">
                        <span className="text-[#404060]">From</span>
                        <span className="text-[#8080A0] font-[family-name:var(--font-jetbrains-mono)]">{tx.from}</span>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className={`text-xs font-semibold font-[family-name:var(--font-jetbrains-mono)] ${
                        tx.amount.startsWith('+') ? 'text-[#10B981]' : tx.amount.includes('KXUSD') ? 'text-[#22D3EE]' : 'text-[#8B5CF6]'
                      }`}>
                        {tx.amount}
                      </span>
                      <p className="text-[10px] text-[#404060] font-[family-name:var(--font-jetbrains-mono)]">#{tx.block}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* ─── Footer ─── */}
      <footer className="border-t border-[#1A1A24] bg-[#0B0B0D] mt-6">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#404060]">
            <Hexagon className="h-3.5 w-3.5 text-[#22D3EE]" />
            <span>NetAgent v0.1.0</span>
            <span className="text-[#1A1A24]">|</span>
            <span>Kite AI Testnet</span>
          </div>
          <div className="flex items-center gap-4 text-[10px] text-[#404060]">
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              RPC Healthy
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              Indexer Synced
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22D3EE]" />
              Probes Active
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
