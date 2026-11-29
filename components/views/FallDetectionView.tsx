'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type { AlertAcknowledgement, Device, MonitorEvent } from '@/types/careconnect';
import {
  formatDateTime,
  formatDuration,
  formatRelativeTime,
  getAlertStatus,
} from '@/lib/analytics';
import { StatusLabel } from '@/components/common/StatusIndicator';

interface FallDetectionViewProps {
  device: Device | null;
  events: MonitorEvent[];
  acknowledgements: AlertAcknowledgement[];
  nowMs: number;
  isCloudMode: boolean;
  onAcknowledgeAlert: (
    event: MonitorEvent,
    status: 'acknowledged' | 'false_alarm' | 'resolved',
    note: string
  ) => void;
}

const FALL_PIPELINE_STAGES = [
  { step: '01', title: 'Possible Free-Fall', desc: 'MPU6050 acceleration magnitude drops below free-fall threshold.' },
  { step: '02', title: 'Impact Detection', desc: 'High-g impact spike detected shortly after free-fall window.' },
  { step: '03', title: 'Orientation Change', desc: 'Gyroscope/accelerometer tilt angle shift beyond upright baseline.' },
  { step: '04', title: 'Post-Impact Inactivity', desc: 'Low motion persistence observed during stillness window.' },
  { step: '05', title: 'Possible Fall Alert', desc: 'ESP32 emits fall_detected event over HTTPS if not cancelled.' },
  { step: '06', title: 'Countdown & Cancellation', desc: 'Patient can cancel false triggers on-device before alert locks.' },
];

export function FallDetectionView({
  device,
  events,
  acknowledgements,
  nowMs,
  isCloudMode,
  onAcknowledgeAlert,
}: FallDetectionViewProps) {
  const [selectedEventId, setSelectedEventId] = useState<string | number | null>(null);
  const [noteText, setNoteText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unacknowledged' | 'acknowledged' | 'false_alarm' | 'resolved'>('all');

  const deviceFallEvents = device
    ? events
        .filter(
          (e) =>
            e.device_id === device.id &&
            (e.event_type === 'fall_detected' || e.event_type === 'fall_cancelled')
        )
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    : [];

  const fallAlerts = deviceFallEvents.filter((e) => e.event_type === 'fall_detected');
  const unresolvedAlerts = fallAlerts.filter(
    (e) => getAlertStatus(e.id, acknowledgements).status === 'unacknowledged'
  );
  const falseAlarms = fallAlerts.filter(
    (e) => getAlertStatus(e.id, acknowledgements).status === 'false_alarm'
  );

  const responseTimes = fallAlerts
    .map((e) => getAlertStatus(e.id, acknowledgements).latestAck?.response_time_seconds)
    .filter((v): v is number => typeof v === 'number');
  const avgResponseSec =
    responseTimes.length > 0
      ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length)
      : null;

  const filteredHistory = deviceFallEvents.filter((e) => {
    if (statusFilter === 'all') return true;
    if (e.event_type === 'fall_cancelled') return false;
    return getAlertStatus(e.id, acknowledgements).status === statusFilter;
  });

  const detailEvent =
    deviceFallEvents.find((e) => String(e.id) === String(selectedEventId)) ?? null;

  const handleAction = (
    ev: MonitorEvent,
    action: 'acknowledged' | 'false_alarm' | 'resolved'
  ) => {
    onAcknowledgeAlert(ev, action, noteText);
    setNoteText('');
    setSelectedEventId(null);
  };

  return (
    <div className="space-y-6">
      {/* Mandatory Experimental Prototype Disclaimer */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <div>
          <span className="font-semibold">Experimental Fall-Detection Prototype:</span>{' '}
          MPU6050 threshold predictions are experimental and not medically validated. Never display or treat a single prediction as a medically confirmed fall.
          {!isCloudMode && ' Current records are clearly labeled simulated preview data.'}
        </div>
      </div>

      {/* Summary Bar */}
      <section className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <div className="text-xs text-slate-500">Awaiting acknowledgement</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {unresolvedAlerts.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Unresolved possible falls</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Total fall alerts</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {fallAlerts.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Preserved audit history</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">False alarms</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {falseAlarms.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Classified by caregiver</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Avg caregiver response</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {avgResponseSec !== null ? formatDuration(avgResponseSec) : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Time to first action</div>
        </div>
      </section>

      {/* Active Unresolved Possible Falls */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Active possible fall alerts
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Alerts awaiting caregiver review for {device?.patient_name || 'selected patient'}
          </p>
        </div>

        {unresolvedAlerts.length === 0 ? (
          <div className="flex items-center gap-3 px-5 py-8 text-xs text-slate-600">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            <span>No unresolved possible fall alerts at this time.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {unresolvedAlerts.map((ev) => (
              <div key={ev.id} className="p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusLabel tone="critical" label="Possible fall detected" icon="alert" />
                      <span className="text-xs font-medium text-slate-700">
                        {device?.patient_name}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-xs text-slate-500">
                        {device?.device_code || device?.name}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-xs text-slate-600 tabular-nums">
                        {formatDateTime(ev.created_at)} ({formatRelativeTime(ev.created_at, nowMs)})
                      </span>
                    </div>

                    <p className="text-sm text-slate-800">{ev.detail || 'Possible fall sequence reported by MPU6050.'}</p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 tabular-nums">
                      <span>Status: Awaiting acknowledgement</span>
                      <span>·</span>
                      <span>
                        Confidence: {ev.confidence !== null ? `${Math.round(ev.confidence * 100)}%` : 'Not reported'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAction(ev, 'acknowledged')}
                      className="rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                    >
                      Acknowledge alert
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAction(ev, 'false_alarm')}
                      className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Mark as false alarm
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedEventId(String(selectedEventId) === String(ev.id) ? null : ev.id)
                      }
                      className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                    >
                      View event details
                    </button>
                  </div>
                </div>

                {String(selectedEventId) === String(ev.id) && (
                  <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
                    <div className="text-xs font-medium text-slate-800">
                      Add caregiver review note (saved with audit timestamp)
                    </div>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        placeholder="e.g., Checked room, patient resting safely / sensor bumped chair..."
                        className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleAction(ev, 'resolved')}
                        className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        Save note &amp; resolve
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Alert & Action Audit History Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Fall alert &amp; caregiver action history
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              All historical alerts and caregiver classifications are preserved
            </p>
          </div>

          <div className="flex flex-wrap gap-1 rounded-md border border-slate-200 bg-slate-50 p-1">
            {(
              [
                ['all', 'All'],
                ['unacknowledged', 'Awaiting'],
                ['acknowledged', 'Acknowledged'],
                ['false_alarm', 'False alarm'],
                ['resolved', 'Resolved'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">
            No fall-related events match the selected filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="px-5 py-2.5 font-medium">Timestamp</th>
                  <th className="px-4 py-2.5 font-medium">Classification</th>
                  <th className="px-4 py-2.5 font-medium text-right">Confidence</th>
                  <th className="px-4 py-2.5 font-medium">Workflow status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Response time</th>
                  <th className="px-4 py-2.5 font-medium">Caregiver note</th>
                  <th className="px-5 py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.map((ev) => {
                  const isCancelled = ev.event_type === 'fall_cancelled';
                  const ack = getAlertStatus(ev.id, acknowledgements);

                  const statusBadge = isCancelled ? (
                    <StatusLabel tone="neutral" label="Cancelled on-device" icon="muted" />
                  ) : ack.status === 'unacknowledged' ? (
                    <StatusLabel tone="critical" label="Possible fall · Open" icon="alert" />
                  ) : ack.status === 'false_alarm' ? (
                    <StatusLabel tone="warning" label="False alarm" icon="warning" />
                  ) : ack.status === 'acknowledged' ? (
                    <StatusLabel tone="nominal" label="Alert acknowledged" icon="check" />
                  ) : (
                    <StatusLabel tone="nominal" label="Alert resolved" icon="check" />
                  );

                  return (
                    <tr key={ev.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTime(ev.created_at)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                        {isCancelled ? 'Fall countdown cancelled' : 'Possible fall detected'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {ev.confidence !== null ? `${Math.round(ev.confidence * 100)}%` : '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{statusBadge}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {ack.latestAck?.response_time_seconds !== null &&
                        ack.latestAck?.response_time_seconds !== undefined
                          ? formatDuration(ack.latestAck.response_time_seconds)
                          : '—'}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-600">
                        {ack.latestAck?.note || ev.detail || '—'}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {!isCancelled && ack.status === 'acknowledged' && (
                          <button
                            type="button"
                            onClick={() => onAcknowledgeAlert(ev, 'resolved', 'Marked resolved')}
                            className="text-xs font-medium text-teal-700 hover:text-teal-800"
                          >
                            Resolve
                          </button>
                        )}
                        {!isCancelled && ack.status === 'unacknowledged' && (
                          <button
                            type="button"
                            onClick={() => onAcknowledgeAlert(ev, 'acknowledged', 'Acknowledged')}
                            className="text-xs font-medium text-teal-700 hover:text-teal-800"
                          >
                            Acknowledge
                          </button>
                        )}
                        {!isCancelled && (ack.status === 'resolved' || ack.status === 'false_alarm') && (
                          <button
                            type="button"
                            onClick={() => setSelectedEventId(ev.id)}
                            className="text-xs text-slate-500 hover:text-slate-800"
                          >
                            Details
                          </button>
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

      {/* Selected Event Inspector Modal-Free Inline Panel */}
      {detailEvent && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldAlert className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Event record details</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEventId(null)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Close
            </button>
          </div>
          <dl className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-slate-500">Event ID</dt>
              <dd className="mt-0.5 font-mono text-slate-800">{String(detailEvent.id)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Recorded at</dt>
              <dd className="mt-0.5 font-mono text-slate-800">{formatDateTime(detailEvent.created_at)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Confidence</dt>
              <dd className="mt-0.5 font-mono text-slate-800">
                {detailEvent.confidence !== null ? `${Math.round(detailEvent.confidence * 100)}%` : 'Not reported'}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-slate-600">{detailEvent.detail}</p>
        </section>
      )}

      {/* Experimental Firmware Pipeline Reference */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-slate-400" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold text-slate-900">
            ESP32 MPU6050 experimental fall-detection sequence
          </h3>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FALL_PIPELINE_STAGES.map((stage) => (
            <div key={stage.step} className="border-t border-slate-100 pt-3">
              <div className="font-mono text-xs font-medium text-teal-700">{stage.step}</div>
              <div className="mt-1 text-xs font-semibold text-slate-900">{stage.title}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">{stage.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
