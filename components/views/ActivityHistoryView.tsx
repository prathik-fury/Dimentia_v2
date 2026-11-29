'use client';

import { useMemo, useState } from 'react';
import { Activity, Clock, Search } from 'lucide-react';
import type {
  AlertAcknowledgement,
  CaregiverSettings,
  Device,
  DeviceHealthRecord,
  MonitorEvent,
} from '@/types/careconnect';
import {
  EVENT_LABELS,
  formatDateTime,
  formatRelativeTime,
  getLastHeartbeatTimestamp,
  isDeviceOnline,
} from '@/lib/analytics';
import { StatusLabel } from '@/components/common/StatusIndicator';

interface ActivityHistoryViewProps {
  devices: Device[];
  selectedDeviceId: string;
  events: MonitorEvent[];
  acknowledgements: AlertAcknowledgement[];
  deviceHealth: DeviceHealthRecord[];
  settings: CaregiverSettings;
  nowMs: number;
}

interface TimelineEntry {
  id: string;
  timestamp: string;
  deviceId: string;
  category: 'connectivity' | 'audio' | 'fall' | 'caregiver' | 'game' | 'motion';
  title: string;
  detail: string;
  tone: 'critical' | 'warning' | 'nominal' | 'neutral';
  confidence: number | null;
  isSimulated?: boolean;
}

export function ActivityHistoryView({
  devices,
  selectedDeviceId,
  events,
  acknowledgements,
  deviceHealth,
  settings,
  nowMs,
}: ActivityHistoryViewProps) {
  const [deviceFilter, setDeviceFilter] = useState<string>(selectedDeviceId || 'all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'today' | '7d' | '30d' | 'all'>('7d');
  const [search, setSearch] = useState('');
  const [includeHeartbeats, setIncludeHeartbeats] = useState(false);

  const selectedDevice = devices.find((d) => d.id === (deviceFilter === 'all' ? selectedDeviceId : deviceFilter)) ?? null;
  const online = selectedDevice
    ? isDeviceOnline(selectedDevice.id, events, deviceHealth, settings.heartbeat_timeout_seconds, nowMs)
    : false;
  const lastBeat = selectedDevice
    ? getLastHeartbeatTimestamp(selectedDevice.id, events, deviceHealth)
    : null;

  const timeline = useMemo<TimelineEntry[]>(() => {
    const windowMs =
      dateFilter === 'today'
        ? 86_400_000
        : dateFilter === '7d'
        ? 7 * 86_400_000
        : dateFilter === '30d'
        ? 30 * 86_400_000
        : Infinity;

    const eventItems: TimelineEntry[] = events
      .filter((e) => includeHeartbeats || e.event_type !== 'device_heartbeat')
      .map((e) => {
        let category: TimelineEntry['category'] = 'motion';
        let tone: TimelineEntry['tone'] = 'neutral';

        if (e.event_type === 'device_online' || e.event_type === 'device_offline' || e.event_type === 'device_heartbeat') {
          category = 'connectivity';
          tone = e.event_type === 'device_offline' ? 'warning' : 'nominal';
        } else if (['normal_speech', 'background_noise', 'shouting', 'screaming'].includes(e.event_type)) {
          category = 'audio';
          tone = e.event_type === 'screaming' ? 'critical' : e.event_type === 'shouting' ? 'warning' : 'neutral';
        } else if (e.event_type === 'fall_detected' || e.event_type === 'fall_cancelled' || e.event_type === 'emergency') {
          category = 'fall';
          tone = e.event_type === 'fall_cancelled' ? 'neutral' : 'critical';
        } else if (e.event_type === 'game_started' || e.event_type === 'game_completed') {
          category = 'game';
          tone = 'nominal';
        }

        return {
          id: `evt-${e.id}`,
          timestamp: e.created_at,
          deviceId: e.device_id,
          category,
          title: EVENT_LABELS[e.event_type],
          detail: e.detail || 'Recorded device event',
          tone,
          confidence: e.confidence,
          isSimulated: e.is_simulated,
        };
      });

    const ackItems: TimelineEntry[] = acknowledgements.map((a) => ({
      id: `ack-${a.id}`,
      timestamp: a.created_at,
      deviceId: a.device_id,
      category: 'caregiver',
      title:
        a.status === 'false_alarm'
          ? 'Caregiver marked false alarm'
          : a.status === 'resolved'
          ? 'Caregiver resolved alert'
          : 'Caregiver acknowledged alert',
      detail: a.note ? `${a.caregiver_label}: ${a.note}` : `Action by ${a.caregiver_label}`,
      tone: 'nominal',
      confidence: null,
      isSimulated: a.is_simulated,
    }));

    const q = search.trim().toLowerCase();

    return [...eventItems, ...ackItems]
      .filter((item) => deviceFilter === 'all' || item.deviceId === deviceFilter)
      .filter((item) => categoryFilter === 'all' || item.category === categoryFilter)
      .filter((item) => nowMs - new Date(item.timestamp).getTime() <= windowMs)
      .filter(
        (item) =>
          !q ||
          item.title.toLowerCase().includes(q) ||
          item.detail.toLowerCase().includes(q)
      )
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [events, acknowledgements, deviceFilter, categoryFilter, dateFilter, search, includeHeartbeats, nowMs]);

  const patientNameFor = (id: string) =>
    devices.find((d) => d.id === id)?.patient_name || id;

  return (
    <div className="space-y-6">
      {/* Separate Current Device Status Strip (keeps heartbeat status separate from timeline) */}
      <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <StatusLabel
            tone={online ? 'nominal' : 'warning'}
            label={online ? 'Device online' : 'Device offline'}
            icon={online ? 'wifi' : 'wifi-off'}
          />
          <span className="text-xs text-slate-600">
            {selectedDevice ? `${selectedDevice.patient_name} · ${selectedDevice.name}` : 'All devices'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1.5 font-mono tabular-nums">
            <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Last heartbeat: {lastBeat ? formatRelativeTime(lastBeat, nowMs) : 'Never'}
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
            <input
              type="checkbox"
              checked={includeHeartbeats}
              onChange={(e) => setIncludeHeartbeats(e.target.checked)}
              className="accent-teal-700"
            />
            <span>Show heartbeat history</span>
          </label>
        </div>
      </section>

      {/* Filters & Chronological Timeline */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Chronological activity timeline
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Unified patient, acoustic, fall, game, and caregiver action log ({timeline.length} entries)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="text"
                aria-label="Search timeline"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search events..."
                className="rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-slate-800 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by patient or device"
              value={deviceFilter}
              onChange={(e) => setDeviceFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
            >
              <option value="all">All patients / devices</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.patient_name} ({d.device_code || d.id})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by event category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
            >
              <option value="all">All categories</option>
              <option value="fall">Fall &amp; Emergency</option>
              <option value="audio">Audio Intelligence</option>
              <option value="caregiver">Caregiver Actions</option>
              <option value="game">OLED Games</option>
              <option value="connectivity">Connectivity</option>
              <option value="motion">Movement</option>
            </select>

            <select
              aria-label="Filter by date range"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as 'today' | '7d' | '30d' | 'all')}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="all">All history</option>
            </select>
          </div>
        </div>

        {timeline.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Activity className="h-7 w-7 text-slate-300" aria-hidden="true" />
            <p className="mt-2 text-xs font-medium text-slate-700">No timeline entries found</p>
            <p className="mt-1 text-xs text-slate-500">Try adjusting the date range or category filter.</p>
          </div>
        ) : (
          <ol className="divide-y divide-slate-100">
            {timeline.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusLabel tone={entry.tone} label={entry.title} />
                    <span className="text-xs font-medium text-slate-700">
                      {patientNameFor(entry.deviceId)}
                    </span>
                    {entry.confidence !== null && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-xs text-slate-600 tabular-nums">
                          {Math.round(entry.confidence * 100)}% confidence
                        </span>
                      </>
                    )}
                    {entry.isSimulated && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="text-[11px] text-amber-700">Simulated</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{entry.detail}</p>
                </div>

                <div className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap sm:text-right">
                  <div>{formatDateTime(entry.timestamp)}</div>
                  <div className="text-[11px] text-slate-400">
                    {formatRelativeTime(entry.timestamp, nowMs)}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
