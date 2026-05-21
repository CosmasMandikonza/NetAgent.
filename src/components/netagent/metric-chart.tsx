'use client';

import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
} from 'recharts';
import { cn } from '@/lib/utils';

interface ChartData {
  time: string;
  [key: string]: string | number;
}

interface MetricChartProps {
  title: string;
  data: ChartData[];
  dataKey: string;
  color: string;
  unit?: string;
  className?: string;
  type?: 'line' | 'area';
}

function CustomTooltip({ active, payload, label, color, unit }: any) {
  if (!active || !payload?.length) return null;

  return (
    <div className="bg-[#1C1C25] border border-[#262636] rounded-md px-3 py-2 shadow-xl">
      <p className="text-xs text-[#404060] font-mono">{label}</p>
      <p className="text-sm font-mono tabular-nums" style={{ color }}>
        {payload[0].value}
        {unit || ''}
      </p>
    </div>
  );
}

export function MetricChart({
  title,
  data,
  dataKey,
  color,
  unit = '',
  className,
  type = 'area',
}: MetricChartProps) {
  const ChartComponent = type === 'area' ? AreaChart : LineChart;

  return (
    <div
      className={cn(
        'bg-[#16161C] border border-[#262636] rounded-lg p-4 hover:border-[#363650] transition-all duration-150',
        className
      )}
    >
      <h3 className="text-xs font-medium text-[#8080A0] uppercase tracking-wider mb-4">
        {title}
      </h3>
      <div className="h-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <ChartComponent data={data}>
            <defs>
              <linearGradient id={`gradient-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                <stop offset="95%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1A1A24" />
            <XAxis
              dataKey="time"
              tick={{ fill: '#404060', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={{ stroke: '#1A1A24' }}
              tickLine={{ stroke: '#1A1A24' }}
            />
            <YAxis
              tick={{ fill: '#404060', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={{ stroke: '#1A1A24' }}
              tickLine={{ stroke: '#1A1A24' }}
            />
            <Tooltip content={<CustomTooltip color={color} unit={unit} />} />
            {type === 'area' ? (
              <Area
                type="monotone"
                dataKey={dataKey}
                stroke={color}
                strokeWidth={2}
                fill={`url(#gradient-${dataKey})`}
                dot={false}
                activeDot={{ r: 4, fill: color, stroke: '#16161C', strokeWidth: 2 }}
              />
            ) : (
              <Line
                type="monotone"
                dataKey={dataKey}
                stroke={color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, fill: color, stroke: '#16161C', strokeWidth: 2 }}
              />
            )}
          </ChartComponent>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
