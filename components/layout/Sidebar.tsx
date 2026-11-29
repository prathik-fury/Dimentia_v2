'use client';

import type { ComponentType } from 'react';
import {
  Activity,
  Cpu,
  FileBarChart2,
  Gamepad2,
  LayoutDashboard,
  Mic2,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { NavSection } from '@/types/careconnect';

interface NavItem {
  id: NavSection;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'fall-detection', label: 'Fall Detection', icon: ShieldAlert },
  { id: 'audio-intelligence', label: 'Audio Intelligence', icon: Mic2 },
  { id: 'game-analysis', label: 'Game Analysis', icon: Gamepad2 },
  { id: 'activity-history', label: 'Activity History', icon: Activity },
  { id: 'device-management', label: 'Device Management', icon: Cpu },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  unacknowledgedCount: number;
  unacknowledgedFalls: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  isCloudMode: boolean;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  unacknowledgedCount,
  unacknowledgedFalls,
  mobileOpen,
  onCloseMobile,
  isCloudMode,
}: SidebarProps) {
  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation drawer"
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-700 text-sm font-semibold text-white">
              CC
            </div>
            <span className="font-display text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
              CareConnect
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close menu"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            const count =
              item.id === 'fall-detection'
                ? unacknowledgedFalls
                : item.id === 'overview'
                ? unacknowledgedCount
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-colors ${
                  active
                    ? 'bg-teal-50 font-medium text-teal-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-teal-700' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {count > 0 && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                      item.id === 'fall-detection'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
          <div className="font-medium text-slate-700">
            {isCloudMode ? 'PostgreSQL / Cloud Sync' : 'Demo Simulation Mode'}
          </div>
          <p className="mt-1 leading-relaxed text-slate-500">
            Prototype caregiver monitor. Metadata only · Not a medical emergency service.
          </p>
        </div>
      </aside>
    </>
  );
}
