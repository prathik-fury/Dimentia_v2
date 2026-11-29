'use client';

import { Bell, ChevronDown, Menu, RefreshCw } from 'lucide-react';
import type { Device, NavSection } from '@/types/careconnect';
import { NAV_ITEMS } from './Sidebar';
import { formatRelativeTime } from '@/lib/analytics';

interface TopBarProps {
  activeSection: NavSection;
  devices: Device[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  onOpenMobileMenu: () => void;
  onRefresh: () => void;
  loading: boolean;
  lastUpdated: Date | null;
  isCloudMode: boolean;
  unacknowledgedCount: number;
  onJumpToAlerts: () => void;
}

export function TopBar({
  activeSection,
  devices,
  selectedDeviceId,
  onSelectDevice,
  onOpenMobileMenu,
  onRefresh,
  loading,
  lastUpdated,
  isCloudMode,
  unacknowledgedCount,
  onJumpToAlerts,
}: TopBarProps) {
  const currentTitle = NAV_ITEMS.find((n) => n.id === activeSection)?.label ?? 'Overview';

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-md border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden text-slate-400 sm:inline">CareConnect</span>
          <span className="hidden text-slate-300 sm:inline">/</span>
          <h1 className="truncate font-display text-base font-semibold text-slate-900">
            {currentTitle}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {devices.length > 0 && (
          <div className="relative">
            <select
              aria-label="Select patient"
              value={selectedDeviceId}
              onChange={(e) => onSelectDevice(e.target.value)}
              className="appearance-none rounded-md border border-slate-200 bg-white py-1.5 pl-3 pr-8 text-xs font-medium text-slate-800 hover:border-slate-300 focus:border-teal-700 focus:outline-none"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.patient_name} · {d.device_code || d.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
          </div>
        )}

        <button
          type="button"
          onClick={onJumpToAlerts}
          className={`relative flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            unacknowledgedCount > 0
              ? 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="tabular-nums">
            {unacknowledgedCount > 0 ? `${unacknowledgedCount} Open` : 'No Open Alerts'}
          </span>
        </button>

        {isCloudMode && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">
              {lastUpdated ? `Synced ${formatRelativeTime(lastUpdated.toISOString())}` : 'Sync'}
            </span>
          </button>
        )}
      </div>
    </header>
  );
}
