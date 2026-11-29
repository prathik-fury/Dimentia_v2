'use client';

import {
  Activity,
  ArrowRight,
  Clock,
  Gamepad2,
  Mic2,
  ShieldAlert,
  Volume2,
  Zap,
} from 'lucide-react';
import type {
  AlertAcknowledgement,
  CaregiverSettings,
  Device,
  DeviceHealthRecord,
  EventType,
  GameSession,
  MonitorEvent,
  NavSection,
} from '@/types/careconnect';
import {
  EVENT_LABELS,
  formatDateTime,
  formatDuration,
  formatRelativeTime,
  getAlertStatus,
  getLastHeartbeatTimestamp,
  isAlertEvent,
  isDeviceOnline,
} from '@/lib/analytics';
import { StatusLabel } from '@/components/common/StatusIndicator';

interface OverviewViewProps {
  device: Device | null;
  events: MonitorEvent[];
  acknowledgements: AlertAcknowledgement[];
  gameSessions: GameSession[];
  deviceHealth: DeviceHealthRecord[];
  settings: CaregiverSettings;
  nowMs: number;
  isCloudMode: boolean;
  onNavigate: (section: NavSection) => void;
  onAcknowledgeAlert: (
    event: MonitorEvent,
    status: 'acknowledged' | 'false_alarm' | 'resolved',
    note: string
  ) => void;
  onSimulateEvent?: (eventType: EventType) => void;
}

export function OverviewView({
  device,
  events,
  acknowledgements,
  gameSessions,
  deviceHealth,
  settings,
  nowMs,
  isCloudMode,
  onNavigate,
  onAcknowledgeAlert,
  onSimulateEvent,
}: OverviewViewProps) {
  const deviceEvents = device ? events.filter((e) => e.device_id === device.id) : [];
  const deviceGames = device ? gameSessions.filter((g) => g.device_id === device.id) : [];
  const online = device
    ? isDeviceOnline(device.id, events, deviceHealth, settings.heartbeat_timeout_seconds, nowMs)
    : false;
  const lastHeartbeat = device ? getLastHeartbeatTimestamp(device.id, events, deviceHealth) : null;

  const nonHeartbeatEvents = deviceEvents.filter((e) => e.event_type !== 'device_heartbeat');
  const recent24h = nonHeartbeatEvents.filter(
    (e) => nowMs - new Date(e.created_at).getTime() <= 86_400_000
  );

  const alertEvents = nonHeartbeatEvents.filter((e) => isAlertEvent(e, settings));
  const openAlerts = alertEvents.filter(
    (e) => getAlertStatus(e.id, acknowledgements).status === 'unacknowledged'
  );

  const fallAlerts24 = recent24h.filter((e) => e.event_type === 'fall_detected').length;
  const shouting24 = recent24h.filter((e) => e.event_type === 'shouting').length;
  const screaming24 = recent24h.filter((e) => e.event_type === 'screaming').length;

  const todayKey = new Date(nowMs).toISOString().slice(0, 10);
  const todaysGames = deviceGames.filter((g) => g.played_at.slice(0, 10) === todayKey);

  return (
    <div className="space-y-6">
      {/* Patient & Connectivity Summary Bar */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Currently monitoring</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-600">{device?.device_code || device?.id || 'No device'}</span>
              {!isCloudMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-amber-700">Simulated Demo Data</span>
                </>
              )}
            </div>
            <h2 className="mt-1 font-display text-xl font-semibold text-slate-900">
              {device?.patient_name || 'No patient linked'}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              {device ? `${device.name}` : 'Connect a device in PostgreSQL/Supabase to begin monitoring.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 md:border-t-0 md:pt-0">
            <div className="text-left md:text-right">
              <div className="text-xs text-slate-500">Device status</div>
              <div className="mt-1">
                {device ? (
                  <StatusLabel
                    tone={online ? 'nominal' : 'warning'}
                    label={online ? 'Online' : 'Offline'}
                    icon={online ? 'wifi' : 'wifi-off'}
                  />
                ) : (
                  <StatusLabel tone="unknown" label="Not configured" icon="unknown" />
                )}
              </div>
            </div>

            <div className="h-8 w-px bg-slate-200 hidden sm:block" />

            <div className="text-left md:text-right">
              <div className="text-xs text-slate-500">Last heartbeat</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-xs font-medium text-slate-800 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>{lastHeartbeat ? formatRelativeTime(lastHeartbeat, nowMs) : 'Never reported'}</span>
              </div>
              {lastHeartbeat && (
                <div className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(lastHeartbeat)}</div>
              )}
            </div>

            <div className="h-8 w-px bg-slate-200 hidden sm:block" />

            <div className="text-left md:text-right">
              <div className="text-xs text-slate-500">Alert status</div>
              <div className="mt-1">
                {openAlerts.length > 0 ? (
                  <StatusLabel
                    tone="critical"
                    label={`${openAlerts.length} awaiting review`}
                    icon="alert"
                  />
                ) : (
                  <StatusLabel tone="nominal" label="No open alerts" icon="check" />
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Immediate Priority Triage for Open Alerts */}
      {openAlerts.length > 0 && (
        <section className="rounded-lg border border-red-200 bg-red-50/60 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
              <div>
                <h3 className="font-display text-sm font-semibold text-red-950">
                  {openAlerts.length} unacknowledged safety alert{openAlerts.length === 1 ? '' : 's'}
                </h3>
                <p className="mt-0.5 text-xs text-red-800">
                  Prototype classifier alerts require caregiver verification. Review or classify below.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('fall-detection')}
              className="inline-flex items-center gap-1.5 self-start rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-50 whitespace-nowrap shrink-0"
            >
              <span>Open Fall Triage</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 divide-y divide-red-200/70 rounded-md border border-red-200 bg-white">
            {openAlerts.slice(0, 3).map((alert) => (
              <div
                key={alert.id}
                className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900">{EVENT_LABELS[alert.event_type]}</span>
                    {alert.confidence !== null && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {Math.round(alert.confidence * 100)}% confidence
                        </span>
                      </>
                    )}
                    <span className="text-slate-300">·</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {formatDateTime(alert.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{alert.detail}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onAcknowledgeAlert(alert, 'acknowledged', 'Reviewed from overview')}
                    className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                  >
                    Acknowledge
                  </button>
                  <button
                    type="button"
                    onClick={() => onAcknowledgeAlert(alert, 'false_alarm', 'Marked false alarm from overview')}
                    className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    False alarm
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Compact Key Metrics Strip (Single Unified Hairline Bar) */}
      <section className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <button
          type="button"
          onClick={() => onNavigate('fall-detection')}
          className="p-4 text-left transition-colors hover:bg-slate-50/70"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Possible falls (24h)</span>
            <ShieldAlert className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {fallAlerts24}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {openAlerts.filter((e) => e.event_type === 'fall_detected').length} awaiting review
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('audio-intelligence')}
          className="p-4 text-left transition-colors hover:bg-slate-50/70"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Possible shouting (24h)</span>
            <Volume2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {shouting24}
          </div>
          <div className="mt-1 text-xs text-slate-500">Threshold {Math.round(settings.shouting_confidence_threshold * 100)}%</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('audio-intelligence')}
          className="p-4 text-left transition-colors hover:bg-slate-50/70"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Possible screaming (24h)</span>
            <Mic2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {screaming24}
          </div>
          <div className="mt-1 text-xs text-slate-500">Threshold {Math.round(settings.screaming_confidence_threshold * 100)}%</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('game-analysis')}
          className="p-4 text-left transition-colors hover:bg-slate-50/70"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Games played today</span>
            <Gamepad2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {todaysGames.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {todaysGames.filter((g) => g.completion_status === 'completed').length} completed
          </div>
        </button>
      </section>

      {/* Main Split: Activity Table + Game & Connectivity Side Panels */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Patient Activity Table */}
        <section className="rounded-lg border border-slate-200 bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Recent patient activity
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Latest events excluding periodic heartbeats
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('activity-history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              <span>Full timeline</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {nonHeartbeatEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <Activity className="h-7 w-7 text-slate-300" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-700">No recorded events yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Events from the ESP32 companion will appear here once ingested.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="px-5 py-2.5 font-medium">Event</th>
                    <th className="px-4 py-2.5 font-medium">Detail</th>
                    <th className="px-4 py-2.5 font-medium text-right">Confidence</th>
                    <th className="px-5 py-2.5 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {nonHeartbeatEvents.slice(0, 8).map((ev) => {
                    const isCritical = ev.event_type === 'fall_detected' || ev.event_type === 'screaming' || ev.event_type === 'emergency';
                    const isWarn = ev.event_type === 'shouting' || ev.event_type === 'device_offline';
                    return (
                      <tr key={ev.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3 align-top whitespace-nowrap">
                          <StatusLabel
                            tone={isCritical ? 'critical' : isWarn ? 'warning' : 'neutral'}
                            label={EVENT_LABELS[ev.event_type]}
                            icon={isCritical ? 'alert' : isWarn ? 'warning' : 'muted'}
                          />
                        </td>
                        <td className="max-w-xs truncate px-4 py-3 text-slate-600">
                          {ev.detail || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {ev.confidence !== null ? `${Math.round(ev.confidence * 100)}%` : '—'}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {formatRelativeTime(ev.created_at, nowMs)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Side Column: Today's Games + Connectivity */}
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Today&apos;s OLED games
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('game-analysis')}
                className="text-xs font-medium text-teal-700 hover:text-teal-800"
              >
                Analytics
              </button>
            </div>

            {todaysGames.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                No Memory Match or Sequence Memory sessions recorded today for this device.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {todaysGames.slice(0, 4).map((g) => (
                  <div key={g.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-slate-800">
                        {g.game_type === 'memory_match' ? 'Memory Match' : 'Sequence Memory'}
                      </div>
                      <div className="text-slate-500 tabular-nums">
                        {formatDuration(g.duration_seconds)} ·{' '}
                        {g.game_type === 'memory_match'
                          ? `${g.moves ?? '—'} moves`
                          : `Level ${g.highest_level ?? '—'}`}
                      </div>
                    </div>
                    <StatusLabel
                      tone={g.completion_status === 'completed' ? 'nominal' : 'warning'}
                      label={g.completion_status === 'completed' ? 'Completed' : 'Abandoned'}
                      icon={g.completion_status === 'completed' ? 'check' : 'warning'}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Connectivity summary
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('device-management')}
                className="text-xs font-medium text-teal-700 hover:text-teal-800"
              >
                Hardware
              </button>
            </div>

            <dl className="mt-3 divide-y divide-slate-100 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500">ESP32 link</dt>
                <dd className="font-medium text-slate-900">{online ? 'Active' : 'Offline'}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500">Heartbeat timeout</dt>
                <dd className="font-mono text-slate-700 tabular-nums">
                  {settings.heartbeat_timeout_seconds}s
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500">Data source</dt>
                <dd className="font-medium text-slate-700">
                  {isCloudMode ? 'PostgreSQL API' : 'Simulated preview'}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      {/* Demo Mode Simulation Bar */}
      {!isCloudMode && onSimulateEvent && (
        <section className="rounded-lg border border-dashed border-slate-300 bg-white p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Zap className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                <span>Demo Event Simulator</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Inject clearly labeled simulated events into this preview session. No real device or database records are altered.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSimulateEvent('normal_speech')}
                className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Normal speech
              </button>
              <button
                type="button"
                onClick={() => onSimulateEvent('movement')}
                className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Movement
              </button>
              <button
                type="button"
                onClick={() => onSimulateEvent('shouting')}
                className="rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
              >
                Possible shouting
              </button>
              <button
                type="button"
                onClick={() => onSimulateEvent('screaming')}
                className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
              >
                Possible screaming
              </button>
              <button
                type="button"
                onClick={() => onSimulateEvent('fall_detected')}
                className="rounded-md border border-red-300 bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
              >
                Possible fall
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
