'use client';

import { useMemo, useState } from 'react';
import { AlertCircle, Download, Printer } from 'lucide-react';
import type {
  AlertAcknowledgement,
  CaregiverSettings,
  Device,
  DeviceHealthRecord,
  GameSession,
  MonitorEvent,
} from '@/types/careconnect';
import {
  AUDIO_EVENT_TYPES,
  EVENT_LABELS,
  computeMemoryMatchStats,
  computeSequenceMemoryStats,
  downloadCsvFile,
  formatDateTime,
  formatDuration,
  getAlertStatus,
  getLastHeartbeatTimestamp,
  isDeviceOnline,
} from '@/lib/analytics';

interface ReportsViewProps {
  device: Device | null;
  events: MonitorEvent[];
  acknowledgements: AlertAcknowledgement[];
  gameSessions: GameSession[];
  deviceHealth: DeviceHealthRecord[];
  settings: CaregiverSettings;
  nowMs: number;
  isCloudMode: boolean;
}

export function ReportsView({
  device,
  events,
  acknowledgements,
  gameSessions,
  deviceHealth,
  settings,
  nowMs,
  isCloudMode,
}: ReportsViewProps) {
  const todayIso = new Date(nowMs).toISOString().slice(0, 10);
  const weekAgoIso = new Date(nowMs - 6 * 86_400_000).toISOString().slice(0, 10);

  const [preset, setPreset] = useState<'daily' | 'weekly' | 'custom'>('weekly');
  const [startDate, setStartDate] = useState(weekAgoIso);
  const [endDate, setEndDate] = useState(todayIso);

  const effectiveStart = preset === 'daily' ? todayIso : preset === 'weekly' ? weekAgoIso : startDate;
  const effectiveEnd = preset === 'daily' ? todayIso : preset === 'weekly' ? todayIso : endDate;

  const { scopedEvents, scopedGames } = useMemo(() => {
    const startMs = new Date(`${effectiveStart}T00:00:00`).getTime();
    const endMs = new Date(`${effectiveEnd}T23:59:59.999`).getTime();

    const evs = events
      .filter((e) => !device || e.device_id === device.id)
      .filter((e) => e.event_type !== 'device_heartbeat')
      .filter((e) => {
        const t = new Date(e.created_at).getTime();
        return t >= startMs && t <= endMs;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const gs = gameSessions
      .filter((g) => !device || g.device_id === device.id)
      .filter((g) => {
        const t = new Date(g.played_at).getTime();
        return t >= startMs && t <= endMs;
      })
      .sort((a, b) => new Date(b.played_at).getTime() - new Date(a.played_at).getTime());

    return { scopedEvents: evs, scopedGames: gs };
  }, [events, gameSessions, device, effectiveStart, effectiveEnd]);

  const audioEvents = scopedEvents.filter((e) => AUDIO_EVENT_TYPES.includes(e.event_type));
  const shoutingCount = scopedEvents.filter((e) => e.event_type === 'shouting').length;
  const screamingCount = scopedEvents.filter((e) => e.event_type === 'screaming').length;
  const fallCount = scopedEvents.filter((e) => e.event_type === 'fall_detected').length;

  const alertEvents = scopedEvents.filter((e) =>
    ['fall_detected', 'screaming', 'shouting', 'emergency'].includes(e.event_type)
  );
  const ackedAlertCount = alertEvents.filter(
    (e) => getAlertStatus(e.id, acknowledgements).status !== 'unacknowledged'
  ).length;

  const mmStats = useMemo(() => computeMemoryMatchStats(scopedGames), [scopedGames]);
  const smStats = useMemo(() => computeSequenceMemoryStats(scopedGames), [scopedGames]);

  const health = device ? deviceHealth.find((h) => h.device_id === device.id) ?? null : null;
  const online = device
    ? isDeviceOnline(device.id, events, deviceHealth, settings.heartbeat_timeout_seconds, nowMs)
    : false;
  const lastBeat = device ? getLastHeartbeatTimestamp(device.id, events, deviceHealth) : null;

  const missingDataNotes = useMemo(() => {
    const notes: string[] = [];
    if (!device) {
      notes.push('No device selected or linked in database.');
      return notes;
    }
    if (!health || health.uptime_seconds === null) {
      notes.push('Continuous hardware uptime counter is not reported by current firmware; only latest heartbeat timestamp is available.');
    }
    if (!health || health.inmp441_status === 'not_reported' || health.oled_status === 'not_reported') {
      notes.push('One or more peripheral health statuses (MPU6050, INMP441, OLED) are Not Reported for this period.');
    }
    if (scopedEvents.length === 0) {
      notes.push('No activity events were recorded during the selected date range.');
    }
    if (scopedGames.length === 0) {
      notes.push('No OLED game telemetry sessions were recorded during the selected date range.');
    }
    return notes;
  }, [device, health, scopedEvents.length, scopedGames.length]);

  const handleExportCsv = () => {
    const headers = ['record_kind', 'timestamp', 'patient', 'device_id', 'type', 'confidence_or_score', 'status_or_detail'];
    const eventRows = scopedEvents.map((e) => [
      'event',
      e.created_at,
      device?.patient_name ?? '',
      e.device_id,
      e.event_type,
      e.confidence ?? '',
      e.detail,
    ]);
    const gameRows = scopedGames.map((g) => [
      'game_session',
      g.played_at,
      device?.patient_name ?? '',
      g.device_id,
      g.game_type,
      g.highest_level ?? g.moves ?? '',
      `${g.completion_status} (${g.duration_seconds}s)`,
    ]);
    downloadCsvFile(
      `careconnect-report-${effectiveStart}-to-${effectiveEnd}.csv`,
      headers,
      [...eventRows, ...gameRows]
    );
  };

  return (
    <div className="space-y-6">
      {/* Controls & Export Actions */}
      <section className="no-print flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex rounded-md border border-slate-200 bg-slate-50 p-1">
            {(
              [
                ['daily', 'Daily report'],
                ['weekly', 'Weekly report'],
                ['custom', 'Custom range'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`rounded px-3 py-1 font-medium transition-colors whitespace-nowrap ${
                  preset === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="Start date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-700"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                aria-label="End date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-700"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </section>

      {/* Printable Report Header */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-2 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="text-xs font-medium text-teal-700">
              CareConnect Caregiver Summary Report {!isCloudMode ? '· Simulated Demo Data' : ''}
            </div>
            <h2 className="mt-1 font-display text-lg font-semibold text-slate-900">
              {device?.patient_name || 'No patient selected'}
            </h2>
            <p className="text-xs text-slate-500">
              Device: {device?.name || '—'} · Period: {effectiveStart} to {effectiveEnd}
            </p>
          </div>
          <div className="text-left text-xs text-slate-500 sm:text-right">
            <div>Generated {formatDateTime(new Date(nowMs).toISOString())}</div>
            <div className="mt-0.5">
              Device link: <strong className="text-slate-800">{online ? 'Online' : 'Offline'}</strong> · Last heartbeat:{' '}
              {lastBeat ? formatDateTime(lastBeat) : 'Not recorded'}
            </div>
          </div>
        </div>

        {/* Missing / Incomplete Data Transparency Box */}
        {missingDataNotes.length > 0 && (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="h-4 w-4 text-amber-700" aria-hidden="true" />
              <span>Incomplete or unreported telemetry notices</span>
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-amber-900">
              {missingDataNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Report Metrics Grid */}
        <div className="mt-6 grid grid-cols-2 gap-6 border-b border-slate-200 pb-6 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <div className="text-xs text-slate-500">Reported uptime</div>
            <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {health?.uptime_seconds !== null && health?.uptime_seconds !== undefined
                ? formatDuration(health.uptime_seconds)
                : 'Not reported'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Total audio events</div>
            <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {audioEvents.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Possible shouting</div>
            <div className="mt-1 font-mono text-lg font-semibold text-amber-700 tabular-nums">
              {shoutingCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Possible screaming</div>
            <div className="mt-1 font-mono text-lg font-semibold text-red-700 tabular-nums">
              {screamingCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Possible fall alerts</div>
            <div className="mt-1 font-mono text-lg font-semibold text-red-700 tabular-nums">
              {fallCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Alerts acknowledged</div>
            <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {ackedAlertCount} / {alertEvents.length}
            </div>
          </div>
        </div>

        {/* Game Summaries inside Report */}
        <div className="mt-6 grid grid-cols-1 gap-6 border-b border-slate-200 pb-6 md:grid-cols-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Memory Match summary ({mmStats.totalGames} sessions)
            </h3>
            <dl className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              <div className="text-slate-500">Completed / Abandoned</div>
              <div className="text-right font-mono text-slate-800 tabular-nums">
                {mmStats.completedGames} / {mmStats.abandonedGames}
              </div>
              <div className="text-slate-500">Average moves</div>
              <div className="text-right font-mono text-slate-800 tabular-nums">
                {mmStats.avgMoves ?? '—'}
              </div>
              <div className="text-slate-500">Average completion time</div>
              <div className="text-right font-mono text-slate-800 tabular-nums">
                {formatDuration(mmStats.avgCompletionSeconds)}
              </div>
            </dl>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Sequence Memory summary ({smStats.totalGames} sessions)
            </h3>
            <dl className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              <div className="text-slate-500">Completed / Abandoned</div>
              <div className="text-right font-mono text-slate-800 tabular-nums">
                {smStats.completedGames} / {smStats.abandonedGames}
              </div>
              <div className="text-slate-500">Highest / Avg level</div>
              <div className="text-right font-mono text-slate-800 tabular-nums">
                {smStats.highestLevel ?? '—'} / {smStats.avgLevel ?? '—'}
              </div>
              <div className="text-slate-500">Avg response time</div>
              <div className="text-right font-mono text-slate-800 tabular-nums">
                {smStats.avgResponseMs !== null ? `${smStats.avgResponseMs}ms` : '—'}
              </div>
            </dl>
          </div>
        </div>

        {/* Patient Activity Timeline inside Report */}
        <div className="mt-6">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Patient activity log ({scopedEvents.length} records)
          </h3>
          {scopedEvents.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No events recorded in this date window.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4 font-medium">Timestamp</th>
                    <th className="py-2 pr-4 font-medium">Event</th>
                    <th className="py-2 pr-4 font-medium text-right">Confidence</th>
                    <th className="py-2 font-medium">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedEvents.slice(0, 50).map((e) => (
                    <tr key={e.id}>
                      <td className="py-2 pr-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTime(e.created_at)}
                      </td>
                      <td className="py-2 pr-4 font-medium text-slate-800 whitespace-nowrap">
                        {EVENT_LABELS[e.event_type]}
                      </td>
                      <td className="py-2 pr-4 text-right font-mono text-slate-700 tabular-nums">
                        {e.confidence !== null ? `${Math.round(e.confidence * 100)}%` : '—'}
                      </td>
                      <td className="py-2 text-slate-600">{e.detail || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
