'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { Search, Bell, Settings, Activity, ChevronDown } from 'lucide-react';
import { StatusDot } from './status-dot';

interface TopNavProps {
  className?: string;
}

export function TopNav({ className }: TopNavProps) {
  return (
    <header
      className={cn(
        'h-14 bg-[#111116] border-b border-[#1A1A24] flex items-center justify-between px-4',
        className
      )}
    >
      {/* Left: Page title + Breadcrumb */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#22D3EE]" />
          <h1 className="text-sm font-semibold text-[#F0F0F6]">Network Overview</h1>
        </div>
        <div className="hidden md:flex items-center gap-1.5 text-xs">
          <span className="text-[#404060]">NetAgent</span>
          <span className="text-[#262636]">/</span>
          <span className="text-[#8080A0]">Dashboard</span>
        </div>
      </div>

      {/* Center: Search */}
      <div className="hidden md:flex items-center flex-1 max-w-md mx-8">
        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#404060]" />
          <input
            type="text"
            placeholder="Search services, txns, addresses..."
            className="w-full bg-[#16161C] border border-[#262636] rounded-md pl-9 pr-3 py-1.5 text-sm text-[#F0F0F6] placeholder-[#404060] focus:border-[#22D3EE] focus:ring-1 focus:ring-[#22D3EE]/20 focus-visible:outline-none transition-all duration-150 font-mono"
          />
          <kbd className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-[#404060] bg-[#0B0B0D] px-1.5 py-0.5 rounded border border-[#1A1A24]">
            /
          </kbd>
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2">
        {/* Network selector */}
        <button className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#16161C] border border-[#262636] text-xs text-[#8080A0] hover:text-[#F0F0F6] hover:border-[#363650] transition-all duration-150">
          <StatusDot status="online" size={6} showRing={false} />
          <span className="font-mono">Kite</span>
          <ChevronDown className="w-3 h-3" />
        </button>

        {/* Notifications */}
        <button className="relative p-2 rounded-md text-[#404060] hover:text-[#8080A0] hover:bg-[#1E1E28] transition-all duration-150">
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-[#22D3EE] rounded-full" />
        </button>

        {/* Settings */}
        <button className="p-2 rounded-md text-[#404060] hover:text-[#8080A0] hover:bg-[#1E1E28] transition-all duration-150">
          <Settings className="w-4 h-4" />
        </button>

        {/* Wallet */}
        <button className="flex items-center gap-2 px-3 py-1.5 bg-[#0891B2] border border-[#22D3EE]/30 text-[#F0F0F6] rounded-md text-xs font-medium hover:bg-[#0E7490] hover:border-[#22D3EE]/60 transition-all duration-150">
          <span className="w-2 h-2 rounded-full bg-[#10B981]" />
          <span className="font-mono">0x7a3f...c291</span>
        </button>
      </div>
    </header>
  );
}
