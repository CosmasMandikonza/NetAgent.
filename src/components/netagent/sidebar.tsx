'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { StatusDot } from './status-dot';
import {
  Activity,
  Search,
  Bell,
  Settings,
  Wifi,
  Server,
  BarChart3,
  Terminal,
  Shield,
  Menu,
  X,
} from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  className?: string;
}

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'services', label: 'Services', icon: Server },
  { id: 'probes', label: 'Probe Feed', icon: Terminal },
  { id: 'reputation', label: 'Reputation', icon: Shield },
  { id: 'network', label: 'Network', icon: Wifi },
];

export function Sidebar({ activeTab, onTabChange, collapsed, onToggleCollapse, className }: SidebarProps) {
  return (
    <aside
      className={cn(
        'bg-[#111116] border-r border-[#1A1A24] flex flex-col transition-all duration-200',
        collapsed ? 'w-16' : 'w-56',
        className
      )}
    >
      {/* Logo */}
      <div className="h-14 flex items-center px-4 border-b border-[#1A1A24]">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md bg-[#0891B2] flex items-center justify-center">
            <Activity className="w-4 h-4 text-[#F0F0F6]" />
          </div>
          {!collapsed && (
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-[#F0F0F6] leading-none">NetAgent</span>
              <span className="text-[10px] text-[#22D3EE] font-mono leading-none mt-0.5">v0.1.0</span>
            </div>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-3 px-2 space-y-1">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={cn(
                'w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-all duration-150',
                isActive
                  ? 'bg-[#1E1E28] text-[#F0F0F6] border border-[#262636]'
                  : 'text-[#8080A0] hover:bg-[#1E1E28]/50 hover:text-[#F0F0F6]'
              )}
              title={collapsed ? item.label : undefined}
            >
              <Icon className={cn('w-4 h-4 shrink-0', isActive && 'text-[#22D3EE]')} />
              {!collapsed && <span>{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Network Status */}
      {!collapsed && (
        <div className="p-3 m-2 bg-[#0B0B0D] rounded-md border border-[#1A1A24]">
          <div className="flex items-center gap-2 mb-2">
            <StatusDot status="online" size={6} showRing={false} />
            <span className="text-[10px] text-[#10B981] uppercase tracking-wider font-medium">Kite Testnet</span>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between">
              <span className="text-[10px] text-[#404060]">Chain ID</span>
              <span className="text-[10px] font-mono text-[#8080A0]">2368</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[10px] text-[#404060]">Block</span>
              <span className="text-[10px] font-mono text-[#8080A0]">#1,247,891</span>
            </div>
          </div>
        </div>
      )}

      {/* Collapse toggle */}
      <div className="p-2 border-t border-[#1A1A24]">
        <button
          onClick={onToggleCollapse}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md text-[#404060] hover:text-[#8080A0] hover:bg-[#1E1E28] transition-all duration-150"
        >
          {collapsed ? <Menu className="w-4 h-4" /> : <X className="w-4 h-4" />}
          {!collapsed && <span className="text-xs">Collapse</span>}
        </button>
      </div>
    </aside>
  );
}
