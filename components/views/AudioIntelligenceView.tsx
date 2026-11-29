'use client';

import { useMemo, useState } from 'react';
import { Mic2, ShieldCheck, Volume2 } from 'lucide-react';
import type {
  AlertAcknowledgement,
  CaregiverSettings,
  Device,
  EventType,
  MonitorEvent,
} from '@/types/careconnect';
import {
  AUDIO_EVENT_TYPES,
  EVENT_LABELS,
  buildDailyBuckets,
  formatDateTime,
  formatRelativeTime,
  getAlertStatus,
} from '@/lib/analytics';
import { HorizontalDistribution, StackedBarChart } from '@/components/charts/SimpleCharts';
import { StatusLabel } from '@/components/common/StatusIndicator';

interface AudioIntelligenceViewProps {
  devices: Device[];
  selectedDeviceId: string;
  events: MonitorEvent[];
  acknowledgements: AlertAcknowledgement[];
  settings: CaregiverSettings;
  nowMs: number;
  onAcknowledgeAlert: (
    event: MonitorEvent,
    status: 'acknowledged' | 'false_alarm' | 'resolved',
    note: string
  ) => void;
}

export function AudioIntelligenceView({
  devices,
  selectedDeviceId,
  events,
  acknowledgements,
  settings,
  nowMs,
  onAcknowledgeAlert,
}: AudioIntelligenceViewProps) {
  const [patientScope, setPatientScope] = useState<'selected' | 'all'>('selected');
  const [dateFilter, setDateFilter] = useState<'today' | '7d' | '30d' | 'all'>('7d');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'normal_speech' | 'background_noise' | 'shouting' | 'screaming'>('all');
  const [applyThreshold, setApplyThreshold] = useState(true);

  const audioEvents = useMemo(() => {
    const windowMs =
      dateFilter === 'today'
        ? 86_400_000
        : dateFilter === '7d'
        ? 7 * 86_400_000
        : dateFilter === '30d'
        ? 30 * 86_400_000
        : Infinity;

    return events
      .filter((e) => AUDIO_EVENT_TYPES.includes(e.event_type))
      .filter((e) => patientScope === 'all' || e.device_id === selectedDeviceId)
      .filter((e) => nowMs - new Date(e.created_at).getTime() <= windowMs)
      .filter((e) => categoryFilter === 'all' || e.event_type === categoryFilter)
      .filter((e) => {
        if (!applyThreshold) return true;
        if (e.event_type === 'shouting' && e.confidence !== null) {
          return e.confidence >= settings.shouting_confidence_threshold;
        }
        if (e.event_type === 'screaming' && e.confidence !== null) {
          return e.confidence >= settings.screaming_confidence_threshold;
        }
        return true;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [
    events,
    patientScope,
    selectedDeviceId,
    dateFilter,
    categoryFilter,
    applyThreshold,
    settings,
    nowMs,
  ]);

  const dailyCounts = useMemo(() => {
    const todayEvents = events.filter(
      (e) =>
        AUDIO_EVENT_TYPES.includes(e.event_type) &&
        (patientScope === 'all' || e.device_id === selectedDeviceId) &&
        nowMs - new Date(e.created_at).getTime() <= 86_400_000
    );
    const weekEvents = events.filter(
      (e) =>
        AUDIO_EVENT_TYPES.includes(e.event_type) &&
        (patientScope === 'all' || e.device_id === selectedDeviceId) &&
        nowMs - new Date(e.created_at).getTime() <= 7 * 86_400_000
    );

    const countBy = (list: MonitorEvent[], t: EventType) =>
      list.filter((e) => e.event_type === t).length;

    return {
      dailyTotal: todayEvents.length,
      weeklyTotal: weekEvents.length,
      dailyShouting: countBy(todayEvents, 'shouting'),
      dailyScreaming: countBy(todayEvents, 'screaming'),
      weeklyShouting: countBy(weekEvents, 'shouting'),
      weeklyScreaming: countBy(weekEvents, 'screaming'),
    };
  }, [events, patientScope, selectedDeviceId, nowMs]);

  const chartBuckets = useMemo(() => {
    const buckets = buildDailyBuckets(7, nowMs);
    const scopeEvents = events.filter(
      (e) =>
        AUDIO_EVENT_TYPES.includes(e.event_type) &&
        (patientScope === 'all' || e.device_id === selectedDeviceId)
    );
    return buckets.map((b) => {
      const dayEvs = scopeEvents.filter((e) => e.created_at.slice(0, 10) === b.key);
      return {
        label: b.label,
        values: {
          normal_speech: dayEvs.filter((e) => e.event_type === 'normal_speech').length,
          background_noise: dayEvs.filter((e) => e.event_type === 'background_noise').length,
          shouting: dayEvs.filter((e) => e.event_type === 'shouting').length,
          screaming: dayEvs.filter((e) => e.event_type === 'screaming').length,
        },
      };
    });
  }, [events, patientScope, selectedDeviceId, nowMs]);

  const urgentAudioAlerts = audioEvents
    .filter((e) => e.event_type === 'shouting' || e.event_type === 'screaming')
    .filter((e) => getAlertStatus(e.id, acknowledgements).status === 'unacknowledged')
    .slice(0, 4);

  const deviceLookup = (id: string) =>
    devices.find((d) => d.id === id)?.patient_name || id;

  return (
    <div className="space-y-6">
      {/* Privacy & Classifier Guardrail Banner */}
      <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
        <div>
          <span className="font-semibold text-slate-900">Acoustic Metadata Only:</span>{' '}
          INMP441 + Edge Impulse classifications store labels and confidence scores only—continuous audio is never recorded or uploaded. Single AI predictions are treated as advisory triggers, not confirmed emergencies.
        </div>
      </div>

      {/* Distinct Alert Styles for Recent Unacknowledged Shouting & Screaming */}
      {urgentAudioAlerts.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {urgentAudioAlerts.map((alert) => {
            const isScream = alert.event_type === 'screaming';
            return (
              <div
                key={alert.id}
                className={`rounded-lg border p-4 ${
                  isScream ? 'border-red-200 bg-red-50/60' : 'border-amber-200 bg-amber-50/60'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <StatusLabel
                      tone={isScream ? 'critical' : 'warning'}
                      label={isScream ? 'Possible screaming detected' : 'Possible shouting detected'}
                      icon={isScream ? 'alert' : 'warning'}
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-700 tabular-nums">
                      <span className="font-mono font-semibold text-slate-900">
                        Confidence: {alert.confidence !== null ? `${Math.round(alert.confidence * 100)}%` : 'N/A'}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span>{formatDateTime(alert.created_at)}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono">{alert.device_id}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAcknowledgeAlert(alert, 'acknowledged', 'Audio alert reviewed')}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Acknowledge
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Daily & Weekly Summary Strip */}
      <section className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <div className="text-xs text-slate-500">Audio events (24h / 7d)</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {dailyCounts.dailyTotal} <span className="text-sm font-normal text-slate-400">/ {dailyCounts.weeklyTotal}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Total classifications</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Possible shouting (24h / 7d)</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {dailyCounts.dailyShouting} <span className="text-sm font-normal text-slate-400">/ {dailyCounts.weeklyShouting}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Min threshold {Math.round(settings.shouting_confidence_threshold * 100)}%</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Possible screaming (24h / 7d)</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {dailyCounts.dailyScreaming} <span className="text-sm font-normal text-slate-400">/ {dailyCounts.weeklyScreaming}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Min threshold {Math.round(settings.screaming_confidence_threshold * 100)}%</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Filtered records</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {audioEvents.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Matching active filters</div>
        </div>
      </section>

      {/* Classification Trends & Distribution */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            7-day acoustic classification trend
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Daily counts across normal speech, background noise, shouting, and screaming
          </p>
          <div className="mt-4">
            <StackedBarChart
              data={chartBuckets}
              series={[
                { key: 'normal_speech', label: 'Normal speech', color: '#0f766e' },
                { key: 'background_noise', label: 'Background noise', color: '#94a3b8' },
                { key: 'shouting', label: 'Possible shouting', color: '#d97706' },
                { key: 'screaming', label: 'Possible screaming', color: '#dc2626' },
              ]}
            />
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Category breakdown
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Distribution within current date &amp; patient filters
          </p>
          <div className="mt-5">
            <HorizontalDistribution
              items={[
                {
                  label: 'Normal speech',
                  count: audioEvents.filter((e) => e.event_type === 'normal_speech').length,
                  color: '#0f766e',
                },
                {
                  label: 'Background noise',
                  count: audioEvents.filter((e) => e.event_type === 'background_noise').length,
                  color: '#94a3b8',
                },
                {
                  label: 'Possible shouting',
                  count: audioEvents.filter((e) => e.event_type === 'shouting').length,
                  color: '#d97706',
                },
                {
                  label: 'Possible screaming',
                  count: audioEvents.filter((e) => e.event_type === 'screaming').length,
                  color: '#dc2626',
                },
              ]}
            />
          </div>
        </section>
      </div>

      {/* Filterable Audio Event History Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Acoustic classification log
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Filter by patient scope, date window, category, and confidence threshold
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Patient scope"
              value={patientScope}
              onChange={(e) => setPatientScope(e.target.value as 'selected' | 'all')}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
            >
              <option value="selected">Selected patient</option>
              <option value="all">All patients</option>
            </select>

            <select
              aria-label="Date range"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as 'today' | '7d' | '30d' | 'all')}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
            >
              <option value="today">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="all">All history</option>
            </select>

            <select
              aria-label="Audio category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(
                  e.target.value as 'all' | 'normal_speech' | 'background_noise' | 'shouting' | 'screaming'
                )
              }
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
            >
              <option value="all">All categories</option>
              <option value="screaming">Possible screaming</option>
              <option value="shouting">Possible shouting</option>
              <option value="normal_speech">Normal speech</option>
              <option value="background_noise">Background noise</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700">
              <input
                type="checkbox"
                checked={applyThreshold}
                onChange={(e) => setApplyThreshold(e.target.checked)}
                className="accent-teal-700"
              />
              <span>Apply thresholds</span>
            </label>
          </div>
        </div>

        {audioEvents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Mic2 className="h-7 w-7 text-slate-300" aria-hidden="true" />
            <p className="mt-2 text-xs font-medium text-slate-700">No audio events match your filters</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="px-5 py-2.5 font-medium">Timestamp</th>
                  <th className="px-4 py-2.5 font-medium">Patient / Device</th>
                  <th className="px-4 py-2.5 font-medium">Classification</th>
                  <th className="px-4 py-2.5 font-medium text-right">Confidence</th>
                  <th className="px-4 py-2.5 font-medium">Detail</th>
                  <th className="px-5 py-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {audioEvents.map((ev) => {
                  const isScream = ev.event_type === 'screaming';
                  const isShout = ev.event_type === 'shouting';
                  const ack = getAlertStatus(ev.id, acknowledgements);

                  return (
                    <tr key={ev.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTime(ev.created_at)}{' '}
                        <span className="text-slate-400">({formatRelativeTime(ev.created_at, nowMs)})</span>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {deviceLookup(ev.device_id)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusLabel
                          tone={isScream ? 'critical' : isShout ? 'warning' : 'neutral'}
                          label={EVENT_LABELS[ev.event_type]}
                          icon={isScream ? 'alert' : isShout ? 'warning' : 'muted'}
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-medium text-slate-800 tabular-nums whitespace-nowrap">
                        {ev.confidence !== null ? `${Math.round(ev.confidence * 100)}%` : '—'}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-600">
                        {ev.detail || '—'}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {isScream || isShout ? (
                          ack.status === 'unacknowledged' ? (
                            <button
                              type="button"
                              onClick={() => onAcknowledgeAlert(ev, 'acknowledged', 'Reviewed in Audio Intelligence')}
                              className="inline-flex items-center gap-1 font-medium text-teal-700 hover:text-teal-800"
                            >
                              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Acknowledge</span>
                            </button>
                          ) : (
                            <span className="text-slate-500 capitalize">{ack.status.replace('_', ' ')}</span>
                          )
                        ) : (
                          <span className="text-slate-400">Logged</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
