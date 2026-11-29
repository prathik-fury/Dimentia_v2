'use client';

import { Code2, Cpu, Info } from 'lucide-react';
import type {
  CaregiverSettings,
  Device,
  DeviceHealthRecord,
  MonitorEvent,
  SensorHealthState,
} from '@/types/careconnect';
import {
  EVENT_LABELS,
  formatDateTime,
  formatDuration,
  formatRelativeTime,
  getLastHeartbeatTimestamp,
  isDeviceOnline,
} from '@/lib/analytics';
import { StatusLabel, type SemanticTone } from '@/components/common/StatusIndicator';

interface DeviceManagementViewProps {
  device: Device | null;
  events: MonitorEvent[];
  deviceHealth: DeviceHealthRecord[];
  settings: CaregiverSettings;
  nowMs: number;
}

function sensorStatusBadge(state: SensorHealthState | undefined) {
  const s = state ?? 'not_reported';
  const map: Record<SensorHealthState, { tone: SemanticTone; label: string; icon: 'check' | 'wifi-off' | 'unknown' | 'alert' }> = {
    connected: { tone: 'nominal', label: 'Connected', icon: 'check' },
    disconnected: { tone: 'warning', label: 'Disconnected', icon: 'wifi-off' },
    not_reported: { tone: 'unknown', label: 'Not reported', icon: 'unknown' },
    error: { tone: 'critical', label: 'Communication error', icon: 'alert' },
  };
  const cfg = map[s];
  return <StatusLabel tone={cfg.tone} label={cfg.label} icon={cfg.icon} />;
}

export function DeviceManagementView({
  device,
  events,
  deviceHealth,
  settings,
  nowMs,
}: DeviceManagementViewProps) {
  const health = device ? deviceHealth.find((h) => h.device_id === device.id) ?? null : null;
  const online = device
    ? isDeviceOnline(device.id, events, deviceHealth, settings.heartbeat_timeout_seconds, nowMs)
    : false;
  const lastBeat = device ? getLastHeartbeatTimestamp(device.id, events, deviceHealth) : null;

  const deviceEvents = device
    ? events
        .filter((e) => e.device_id === device.id)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 12)
    : [];

  return (
    <div className="space-y-6">
      {/* Honest Sensor Reporting Disclaimer */}
      <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
        <div>
          <span className="font-semibold text-slate-900">Hardware Diagnostics Transparency:</span>{' '}
          An online ESP32 connection does not imply peripheral sensors are healthy. Subsystems (MPU6050, INMP441, OLED) display <span className="font-mono font-medium">Not reported</span> unless the firmware explicitly transmits diagnostics to <code className="font-mono">/api/device-health</code>.
        </div>
      </div>

      {/* ESP32 Controller Overview */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-700">
              <Cpu className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {device?.name || 'No ESP32 device selected'}
              </h2>
              <p className="font-mono text-xs text-slate-500">
                ID: {device?.device_code || device?.id || '—'} · Assigned to {device?.patient_name || 'Unassigned'}
              </p>
            </div>
          </div>

          <StatusLabel
            tone={online ? 'nominal' : 'warning'}
            label={online ? 'Connected' : 'Disconnected'}
            icon={online ? 'wifi' : 'wifi-off'}
          />
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <dt className="text-slate-500">Connection status</dt>
            <dd className="mt-1 font-medium text-slate-900">{online ? 'Connected' : 'Disconnected'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Last heartbeat</dt>
            <dd className="mt-1 font-mono text-slate-800 tabular-nums">
              {lastBeat ? formatRelativeTime(lastBeat, nowMs) : 'Not reported'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Last communication</dt>
            <dd className="mt-1 font-mono text-slate-800 tabular-nums">
              {lastBeat ? formatDateTime(lastBeat) : 'Not reported'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Firmware version</dt>
            <dd className="mt-1 font-mono text-slate-800">
              {health?.firmware_version || 'Not reported'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Wi-Fi signal (RSSI)</dt>
            <dd className="mt-1 font-mono text-slate-800 tabular-nums">
              {health?.wifi_rssi !== null && health?.wifi_rssi !== undefined
                ? `${health.wifi_rssi} dBm`
                : 'Not reported'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Reported uptime</dt>
            <dd className="mt-1 font-mono text-slate-800 tabular-nums">
              {health?.uptime_seconds !== null && health?.uptime_seconds !== undefined
                ? formatDuration(health.uptime_seconds)
                : 'Not reported'}
            </dd>
          </div>
        </dl>
      </section>

      {/* Peripheral Hardware Subsystems Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Peripheral sensor &amp; display status
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Reported health checks from onboard I2C / I2S peripherals
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-5 py-2.5 font-medium">Module</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Reported status</th>
                <th className="px-5 py-2.5 font-medium text-right">Last successful health check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-5 py-3.5 font-medium text-slate-900">MPU6050 (IMU)</td>
                <td className="px-4 py-3.5 text-slate-600">6-axis accelerometer &amp; gyroscope for motion and experimental fall detection</td>
                <td className="px-4 py-3.5">{sensorStatusBadge(health?.mpu6050_status)}</td>
                <td className="px-5 py-3.5 text-right font-mono text-slate-600 tabular-nums">
                  {health?.mpu6050_checked_at ? formatDateTime(health.mpu6050_checked_at) : 'Not reported'}
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-medium text-slate-900">INMP441 (I2S Microphone)</td>
                <td className="px-4 py-3.5 text-slate-600">Digital MEMS microphone feeding Edge Impulse audio classification</td>
                <td className="px-4 py-3.5">{sensorStatusBadge(health?.inmp441_status)}</td>
                <td className="px-5 py-3.5 text-right font-mono text-slate-600 tabular-nums">
                  {health?.inmp441_checked_at ? formatDateTime(health.inmp441_checked_at) : 'Not reported'}
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-medium text-slate-900">OLED Companion Display</td>
                <td className="px-4 py-3.5 text-slate-600">Animated eyes, fall countdown prompt, and Memory Match / Sequence Memory UI</td>
                <td className="px-4 py-3.5">{sensorStatusBadge(health?.oled_status)}</td>
                <td className="px-5 py-3.5 text-right font-mono text-slate-600 tabular-nums">
                  {health?.oled_checked_at ? formatDateTime(health.oled_checked_at) : 'Not reported'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Firmware Telemetry Contract + Device Event Log */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Recent device communications
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Latest 12 packets received for this wearable
            </p>
          </div>
          {deviceEvents.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500">
              No communication records yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {deviceEvents.map((ev) => (
                <div key={ev.id} className="flex items-center justify-between px-5 py-2.5 text-xs">
                  <div>
                    <span className="font-medium text-slate-800">{EVENT_LABELS[ev.event_type]}</span>
                    {ev.detail && <span className="ml-2 text-slate-500">{ev.detail}</span>}
                  </div>
                  <span className="font-mono text-slate-500 tabular-nums whitespace-nowrap">
                    {formatDateTime(ev.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-slate-900 p-5 text-xs text-slate-200">
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Code2 className="h-4 w-4 text-teal-400" aria-hidden="true" />
            <span>Required Firmware Health Telemetry</span>
          </div>
          <p className="mt-1.5 leading-relaxed text-slate-300">
            To populate MPU6050, INMP441, OLED, RSSI, and firmware version reliably without flooding the activity log, update ESP32 firmware to POST periodic diagnostics every 60 seconds:
          </p>
          <pre className="mt-3 overflow-x-auto rounded border border-slate-700 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
{`POST /api/device-health
Content-Type: application/json
x-device-key: <DEVICE_API_KEY>

{
  "device_id": "esp32-01",
  "firmware_version": "v1.5.0",
  "wifi_rssi": -61,
  "uptime_seconds": 3600,
  "mpu6050_status": "connected",
  "inmp441_status": "connected",
  "oled_status": "connected"
}`}
          </pre>
        </section>
      </div>
    </div>
  );
}
