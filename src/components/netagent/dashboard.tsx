'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { cn } from '@/lib/utils';
import { useNetAgentStore, Service } from '@/lib/netagent-store';
import {
  generateMockServices,
  generateMockProbeEvent,
  generateMockNetworkStats,
  generateLatencyHistory,
  generateSuccessRateHistory,
  generateRevenueHistory,
} from '@/lib/mock-data';
import { Sidebar } from '@/components/netagent/sidebar';
import { TopNav } from '@/components/netagent/top-nav';
import { NetworkStatsGrid } from '@/components/netagent/stats-grid';
import { ServiceTable } from '@/components/netagent/service-table';
import { ProbeFeed } from '@/components/netagent/probe-feed';
import { ServiceDetailPanel } from '@/components/netagent/service-detail';
import { MetricChart } from '@/components/netagent/metric-chart';
import { StatusDot, StatusBadge } from '@/components/netagent/status-dot';
import { Terminal, TrendingUp, Activity, Server, Shield, Zap } from 'lucide-react';

export default function NetAgentDashboard() {
  const {
    services,
    probeFeed,
    networkStats,
    selectedService,
    setServices,
    addProbeEvent,
    setNetworkStats,
    selectService,
  } = useNetAgentStore();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [latencyData] = useState(() => generateLatencyHistory());
  const [successData] = useState(() => generateSuccessRateHistory());
  const [revenueData] = useState(() => generateRevenueHistory());
  const [isLive, setIsLive] = useState(true);

  // Initialize mock data
  useEffect(() => {
    const mockServices = generateMockServices();
    setServices(mockServices);
    setNetworkStats(generateMockNetworkStats(mockServices));
  }, [setServices, setNetworkStats]);

  // Simulate live probe events
  useEffect(() => {
    if (!isLive || services.length === 0) return;

    const interval = setInterval(() => {
      const event = generateMockProbeEvent(services);
      addProbeEvent(event);

      // Periodically update network stats
      setNetworkStats(generateMockNetworkStats(services));
    }, 1500 + Math.random() * 2000);

    return () => clearInterval(interval);
  }, [isLive, services, addProbeEvent, setNetworkStats]);

  const handleSelectService = useCallback(
    (service: Service) => {
      selectService(service);
    },
    [selectService]
  );

  return (
    <div className="h-screen flex bg-[#0B0B0D] overflow-hidden">
      {/* Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Nav */}
        <TopNav />

        {/* Content Area */}
        <main className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Stats Grid */}
          <NetworkStatsGrid stats={networkStats} />

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <MetricChart
              title="Avg Latency (24h)"
              data={latencyData}
              dataKey="latency"
              color="#22D3EE"
              unit="ms"
            />
            <MetricChart
              title="Success Rate (24h)"
              data={successData}
              dataKey="rate"
              color="#10B981"
              unit="%"
            />
            <MetricChart
              title="Revenue (24h)"
              data={revenueData}
              dataKey="revenue"
              color="#A8E6CF"
              unit=" KX"
            />
          </div>

          {/* Main Content: Table + Probe Feed + Detail */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
            {/* Services Table */}
            <div
              className={cn(
                'bg-[#16161C] border border-[#262636] rounded-lg overflow-hidden',
                selectedService ? 'xl:col-span-1' : 'xl:col-span-2'
              )}
            >
              <div className="flex items-center justify-between p-4 border-b border-[#1A1A24]">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-[#22D3EE]" />
                  <h2 className="text-sm font-semibold text-[#F0F0F6]">Registered Services</h2>
                  <span className="text-xs font-mono text-[#404060]">
                    ({services.length})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {/* Status Filter Pills */}
                  <div className="hidden md:flex items-center gap-1">
                    {(['online', 'warn', 'offline', 'pending'] as const).map((status) => {
                      const count = services.filter((s) => s.status === status).length;
                      return (
                        <button
                          key={status}
                          className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium bg-[#0B0B0D] border border-[#1A1A24] text-[#8080A0] hover:text-[#F0F0F6] hover:border-[#262636] transition-all duration-150"
                        >
                          <StatusDot status={status} size={5} showRing={false} />
                          {count}
                        </button>
                      );
                    })}
                  </div>
                  <button className="px-3 py-1.5 bg-[#0891B2] border border-[#22D3EE]/30 text-[#F0F0F6] rounded-md text-xs font-medium hover:bg-[#0E7490] hover:border-[#22D3EE]/60 transition-all duration-150">
                    + Register
                  </button>
                </div>
              </div>
              <ServiceTable
                services={services}
                selectedService={selectedService}
                onSelectService={handleSelectService}
              />
            </div>

            {/* Probe Feed */}
            <div className="bg-[#16161C] border border-[#262636] rounded-lg overflow-hidden">
              <div className="flex items-center justify-between p-4 border-b border-[#1A1A24]">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#8B5CF6]" />
                  <h2 className="text-sm font-semibold text-[#F0F0F6]">Probe Feed</h2>
                  <span className="flex items-center gap-1">
                    <span
                      className={cn(
                        'w-1.5 h-1.5 rounded-full',
                        isLive ? 'bg-[#10B981] animate-pulse' : 'bg-[#404060]'
                      )}
                    />
                    <span className="text-[10px] text-[#404060] font-mono">
                      {isLive ? 'LIVE' : 'PAUSED'}
                    </span>
                  </span>
                </div>
                <button
                  onClick={() => setIsLive(!isLive)}
                  className={cn(
                    'px-2 py-1 rounded-md text-[10px] font-medium border transition-all duration-150',
                    isLive
                      ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981] hover:bg-[#10B981]/20'
                      : 'bg-[#404060]/10 border-[#262636] text-[#404060] hover:bg-[#1E1E28] hover:text-[#8080A0]'
                  )}
                >
                  {isLive ? 'Pause' : 'Resume'}
                </button>
              </div>

              {/* Feed header labels */}
              <div className="px-4 py-2 border-b border-[#1A1A24] font-mono text-[10px] text-[#404060] flex items-center gap-2">
                <span className="min-w-[70px]">TIME</span>
                <span className="w-2" />
                <span className="min-w-[140px]">SERVICE</span>
                <span className="min-w-[60px] text-right">LATENCY</span>
                <span className="min-w-[50px] text-center">STATUS</span>
                <span className="min-w-[80px]">AMOUNT</span>
              </div>

              <ProbeFeed events={probeFeed} maxHeight="calc(100vh - 520px)" />
            </div>

            {/* Service Detail Panel */}
            {selectedService && (
              <div className="xl:col-span-1">
                <ServiceDetailPanel
                  service={selectedService}
                  onClose={() => selectService(null)}
                />
              </div>
            )}
          </div>

          {/* Bottom Section: x402 Payment Status + Recent Transactions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* x402 Payment Status */}
            <div className="bg-[#16161C] border border-[#262636] rounded-lg p-4">
              <div className="flex items-center gap-2 mb-4">
                <Shield className="w-4 h-4 text-[#22D3EE]" />
                <h2 className="text-sm font-semibold text-[#F0F0F6]">x402 Payment Status</h2>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between py-2 border-b border-[#1A1A24]">
                  <div className="flex items-center gap-2">
                    <StatusDot status="online" size={6} showRing={false} />
                    <span className="text-xs text-[#8080A0]">Facilitator</span>
                  </div>
                  <span className="text-xs font-mono text-[#10B981]">x402.pieverse.io</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-[#1A1A24]">
                  <div className="flex items-center gap-2">
                    <StatusDot status="online" size={6} showRing={false} />
                    <span className="text-xs text-[#8080A0]">KXUSD Token</span>
                  </div>
                  <span className="text-xs font-mono text-[#A8E6CF]">
                    0x1b74...c293
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-[#1A1A24]">
                  <div className="flex items-center gap-2">
                    <StatusDot status="online" size={6} showRing={false} />
                    <span className="text-xs text-[#8080A0]">EIP-3009</span>
                  </div>
                  <span className="text-xs font-mono text-[#8080A0]">Active</span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-2">
                    <StatusDot status="pending" size={6} showRing={false} />
                    <span className="text-xs text-[#8080A0]">Gas Price</span>
                  </div>
                  <span className="text-xs font-mono text-[#F59E0B]">0.001 KX</span>
                </div>
              </div>
            </div>

            {/* Recent On-Chain Activity */}
            <div className="bg-[#16161C] border border-[#262636] rounded-lg p-4">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[#F59E0B]" />
                  <h2 className="text-sm font-semibold text-[#F0F0F6]">On-Chain Activity</h2>
                </div>
                <button className="text-[10px] text-[#0891B2] hover:text-[#22D3EE] transition-colors duration-150">
                  View All
                </button>
              </div>
              <div className="space-y-2 max-h-[200px] overflow-y-auto">
                {probeFeed.slice(0, 8).map((event) => (
                  <div
                    key={event.id}
                    className="flex items-center justify-between py-1.5 border-b border-[#1A1A24] last:border-0"
                  >
                    <div className="flex items-center gap-2">
                      <StatusDot
                        status={
                          event.status === 'SUCCESS'
                            ? 'online'
                            : event.status === 'FAILED'
                            ? 'offline'
                            : 'pending'
                        }
                        size={5}
                        showRing={false}
                      />
                      <span className="text-xs text-[#8080A0]">{event.serviceName}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {event.amount && (
                        <span className="text-[10px] font-mono text-[#A8E6CF]">
                          {event.amount} KX
                        </span>
                      )}
                      {event.txHash && (
                        <span className="text-[10px] font-mono text-[#404060]">
                          {event.txHash}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
