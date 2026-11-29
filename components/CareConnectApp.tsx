'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type AlertAcknowledgement,
  type CaregiverSettings,
  type Device,
  type DeviceHealthRecord,
  type GameSession,
  type MonitorEvent,
  type NavSection,
} from '@/types/careconnect';
import { EVENT_LABELS, getAlertStatus, isAlertEvent } from '@/lib/analytics';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { OverviewView } from '@/components/views/OverviewView';
import { FallDetectionView } from '@/components/views/FallDetectionView';
import { AudioIntelligenceView } from '@/components/views/AudioIntelligenceView';
import { GameAnalysisView } from '@/components/views/GameAnalysisView';
import { ActivityHistoryView } from '@/components/views/ActivityHistoryView';
import { DeviceManagementView } from '@/components/views/DeviceManagementView';
import { ReportsView } from '@/components/views/ReportsView';
import { SettingsView } from '@/components/views/SettingsView';

export function CareConnectApp() {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [devices, setDevices] = useState<Device[]>([]);
  const [events, setEvents] = useState<MonitorEvent[]>([]);
  const [acknowledgements, setAcknowledgements] = useState<AlertAcknowledgement[]>([]);
  const [gameSessions, setGameSessions] = useState<GameSession[]>([]);
  const [deviceHealth, setDeviceHealth] = useState<DeviceHealthRecord[]>([]);
  const [settings, setSettings] = useState<CaregiverSettings>(DEFAULT_SETTINGS);

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const seenAlertIdsRef = useRef<Set<string>>(new Set());

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/events', { cache: 'no-store' });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Unable to reach CareConnect API');
      }

      const nextDevices: Device[] = data.devices || [];
      const nextEvents: MonitorEvent[] = data.events || [];
      setDevices(nextDevices);
      setEvents(nextEvents);
      setAcknowledgements(data.acknowledgements || []);
      setGameSessions(data.gameSessions || []);
      setDeviceHealth(data.deviceHealth || []);
      if (data.settings) setSettings(data.settings);

      setSelectedDeviceId((prev) =>
        prev && nextDevices.some((d) => d.id === prev) ? prev : nextDevices[0]?.id || ''
      );
      setLastUpdated(new Date());
      setError('');
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Configure DATABASE_URL and run the schema migration to receive live ESP32 data.`
          : 'Database connection unavailable.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshData();
    const id = setInterval(() => void refreshData(), 10_000);
    return () => clearInterval(id);
  }, [refreshData]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  const selectedDevice = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) ?? devices[0] ?? null,
    [devices, selectedDeviceId]
  );

  // Compute open unacknowledged alerts for selected patient
  const openAlertsForSelected = useMemo(() => {
    if (!selectedDevice) return [];
    return events
      .filter((e) => e.device_id === selectedDevice.id)
      .filter((e) => isAlertEvent(e, settings))
      .filter((e) => getAlertStatus(e.id, acknowledgements).status === 'unacknowledged');
  }, [events, acknowledgements, selectedDevice, settings]);

  const openFallCount = openAlertsForSelected.filter((e) => e.event_type === 'fall_detected').length;

  // Dispatch optional browser notification only when explicitly granted & newly seen
  useEffect(() => {
    if (
      !settings.browser_notifications_enabled ||
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      Notification.permission !== 'granted'
    ) {
      return;
    }

    for (const alert of openAlertsForSelected) {
      const key = String(alert.id);
      if (!seenAlertIdsRef.current.has(key)) {
        seenAlertIdsRef.current.add(key);
        if (seenAlertIdsRef.current.size > 1) {
          new Notification(`CareConnect: ${EVENT_LABELS[alert.event_type]}`, {
            body: `${selectedDevice?.patient_name || 'Patient'} · ${alert.detail || 'Review required'}`,
          });
        }
      }
    }
  }, [openAlertsForSelected, settings.browser_notifications_enabled, selectedDevice]);

  const handleAcknowledgeAlert = async (
    event: MonitorEvent,
    status: 'acknowledged' | 'false_alarm' | 'resolved',
    note: string
  ) => {
    try {
      const res = await fetch('/api/alerts/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: event.id,
          device_id: event.device_id,
          status,
          note,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record acknowledgement');
      if (data.acknowledgement) {
        setAcknowledgements((prev) => [data.acknowledgement, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save alert action');
    }
  };

  const handleAcknowledgeMany = async (
    targetEvents: MonitorEvent[],
    status: 'acknowledged' | 'false_alarm' | 'resolved',
    note: string
  ) => {
    if (targetEvents.length === 0) return;
    try {
      const res = await fetch('/api/alerts/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_ids: targetEvents.map((e) => e.id),
          status,
          note,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record acknowledgements');
      if (Array.isArray(data.acknowledgements)) {
        setAcknowledgements((prev) => [...data.acknowledgements, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save bulk alert action');
    }
  };

  const handleSaveSettings = async (next: CaregiverSettings) => {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Unable to save settings');
    }
    setSettings(next);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        unacknowledgedCount={openAlertsForSelected.length}
        unacknowledgedFalls={openFallCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeSection={activeSection}
          devices={devices}
          selectedDeviceId={selectedDevice?.id ?? ''}
          onSelectDevice={setSelectedDeviceId}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onRefresh={() => void refreshData()}
          loading={loading}
          lastUpdated={lastUpdated}
          unacknowledgedCount={openAlertsForSelected.length}
          onJumpToAlerts={() => setActiveSection(openFallCount > 0 ? 'fall-detection' : 'audio-intelligence')}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8">
          {error && (
            <div className="no-print mb-6 flex items-center gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {activeSection === 'overview' && (
            <OverviewView
              device={selectedDevice}
              events={events}
              acknowledgements={acknowledgements}
              gameSessions={gameSessions}
              deviceHealth={deviceHealth}
              settings={settings}
              nowMs={nowMs}
              onNavigate={setActiveSection}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onAcknowledgeMany={handleAcknowledgeMany}
            />
          )}

          {activeSection === 'fall-detection' && (
            <FallDetectionView
              device={selectedDevice}
              events={events}
              acknowledgements={acknowledgements}
              nowMs={nowMs}
              onAcknowledgeAlert={handleAcknowledgeAlert}
            />
          )}

          {activeSection === 'audio-intelligence' && (
            <AudioIntelligenceView
              devices={devices}
              selectedDeviceId={selectedDevice?.id ?? ''}
              events={events}
              acknowledgements={acknowledgements}
              settings={settings}
              nowMs={nowMs}
              onAcknowledgeAlert={handleAcknowledgeAlert}
            />
          )}

          {activeSection === 'game-analysis' && (
            <GameAnalysisView
              device={selectedDevice}
              sessions={gameSessions}
              nowMs={nowMs}
            />
          )}

          {activeSection === 'activity-history' && (
            <ActivityHistoryView
              devices={devices}
              selectedDeviceId={selectedDevice?.id ?? ''}
              events={events}
              acknowledgements={acknowledgements}
              deviceHealth={deviceHealth}
              settings={settings}
              nowMs={nowMs}
            />
          )}

          {activeSection === 'device-management' && (
            <DeviceManagementView
              device={selectedDevice}
              events={events}
              deviceHealth={deviceHealth}
              settings={settings}
              nowMs={nowMs}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              device={selectedDevice}
              events={events}
              acknowledgements={acknowledgements}
              gameSessions={gameSessions}
              deviceHealth={deviceHealth}
              settings={settings}
              nowMs={nowMs}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={settings}
              onSaveSettings={handleSaveSettings}
            />
          )}
        </main>
      </div>
    </div>
  );
}
