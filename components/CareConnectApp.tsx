'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ShieldAlert } from 'lucide-react';
import type {
  AlertAcknowledgement,
  CaregiverSettings,
  Device,
  DeviceHealthRecord,
  EventType,
  GameSession,
  GameType,
  MonitorEvent,
  NavSection,
} from '@/types/careconnect';
import {
  DEFAULT_SETTINGS,
  createDemoAcknowledgements,
  createDemoDeviceHealth,
  createDemoDevices,
  createDemoEvents,
  createDemoGameSessions,
} from '@/lib/demo-data';
import { EVENT_LABELS, getAlertStatus, isAlertEvent } from '@/lib/analytics';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '@/lib/supabase-browser';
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

const CLOUD_MODE = process.env.NEXT_PUBLIC_CLOUD_MODE === 'true';

export function CareConnectApp() {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [devices, setDevices] = useState<Device[]>(() => (CLOUD_MODE ? [] : createDemoDevices()));
  const [events, setEvents] = useState<MonitorEvent[]>(() => (CLOUD_MODE ? [] : createDemoEvents()));
  const [acknowledgements, setAcknowledgements] = useState<AlertAcknowledgement[]>(() =>
    CLOUD_MODE ? [] : createDemoAcknowledgements()
  );
  const [gameSessions, setGameSessions] = useState<GameSession[]>(() =>
    CLOUD_MODE ? [] : createDemoGameSessions()
  );
  const [deviceHealth, setDeviceHealth] = useState<DeviceHealthRecord[]>(() =>
    CLOUD_MODE ? [] : createDemoDeviceHealth()
  );
  const [settings, setSettings] = useState<CaregiverSettings>(DEFAULT_SETTINGS);

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(() =>
    CLOUD_MODE ? '' : 'demo-01'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // In-memory auth token only (never persisted to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'supabase' | 'passcode' | 'open'>('open');
  const [authRequired, setAuthRequired] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState('');

  const seenAlertIdsRef = useRef<Set<string>>(new Set());

  // Check authentication mode on mount when in cloud mode
  useEffect(() => {
    if (!CLOUD_MODE) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/session', { cache: 'no-store' });
        if (!res.ok) return;
        const info = (await res.json()) as {
          supabaseAuthEnabled?: boolean;
          passcodeAuthEnabled?: boolean;
        };
        if (cancelled) return;

        if (info.supabaseAuthEnabled && isSupabaseClientConfigured()) {
          setAuthMode('supabase');
          const supabase = getSupabaseBrowserClient();
          const { data } = await supabase!.auth.getSession();
          if (data.session?.access_token) {
            setAuthToken(data.session.access_token);
            setAuthRequired(false);
          } else {
            setAuthRequired(true);
          }
        } else if (info.passcodeAuthEnabled) {
          setAuthMode('passcode');
          setAuthRequired(true);
        } else {
          setAuthMode('open');
          setAuthRequired(false);
        }
      } catch {
        // Ignore transient session probe errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for Supabase auth state changes if configured
  useEffect(() => {
    if (!CLOUD_MODE || !isSupabaseClientConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.access_token) {
        setAuthToken(session.access_token);
        setAuthRequired(false);
      } else {
        setAuthToken(null);
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  const refreshCloudData = useCallback(async () => {
    if (!CLOUD_MODE || authRequired) return;
    setLoading(true);
    try {
      const headers: HeadersInit = authToken ? { Authorization: `Bearer ${authToken}` } : {};
      const res = await fetch('/api/events', { cache: 'no-store', headers });
      const data = await res.json();

      if (res.status === 401) {
        setAuthRequired(true);
        return;
      }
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
          ? `${err.message}. Retrying automatically on next sync cycle.`
          : 'Connection interrupted. Retrying automatically.'
      );
    } finally {
      setLoading(false);
    }
  }, [authRequired, authToken]);

  useEffect(() => {
    if (!CLOUD_MODE || authRequired) return;
    void refreshCloudData();
    const id = setInterval(() => void refreshCloudData(), 10_000);
    return () => clearInterval(id);
  }, [refreshCloudData, authRequired]);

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
    const responseSec = Math.max(
      0,
      Math.round((Date.now() - new Date(event.created_at).getTime()) / 1000)
    );

    if (!CLOUD_MODE) {
      const demoAck: AlertAcknowledgement = {
        id: `sim-ack-${Date.now()}`,
        event_id: event.id,
        device_id: event.device_id,
        status,
        caregiver_label: 'Demo Caregiver',
        note: note || `Marked as ${status.replace('_', ' ')}`,
        response_time_seconds: responseSec,
        created_at: new Date().toISOString(),
        is_simulated: true,
      };
      setAcknowledgements((prev) => [demoAck, ...prev]);
      return;
    }

    try {
      const headers: HeadersInit = {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      };
      const res = await fetch('/api/alerts/acknowledge', {
        method: 'POST',
        headers,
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

  const handleSaveSettings = async (next: CaregiverSettings) => {
    setSettings(next);
    if (!CLOUD_MODE) return;
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    };
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers,
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Unable to save settings');
    }
  };

  const handleSimulateEvent = (eventType: EventType) => {
    if (CLOUD_MODE || !selectedDevice) return;
    const nowIso = new Date().toISOString();
    const confidence =
      eventType === 'fall_detected'
        ? 0.91
        : eventType === 'screaming'
        ? 0.89
        : eventType === 'shouting'
        ? 0.84
        : eventType === 'normal_speech'
        ? 0.93
        : null;

    const detailMap: Partial<Record<EventType, string>> = {
      fall_detected: 'Simulated possible fall sequence (MPU6050 prototype test)',
      screaming: 'Simulated possible screaming classification (INMP441)',
      shouting: 'Simulated possible shouting classification (INMP441)',
      normal_speech: 'Simulated routine conversational audio',
      movement: 'Simulated patient movement activity',
    };

    const newEv: MonitorEvent = {
      id: `sim-evt-${Date.now()}`,
      device_id: selectedDevice.id,
      event_type: eventType,
      confidence,
      detail: detailMap[eventType] || 'Simulated event',
      created_at: nowIso,
      is_simulated: true,
    };

    setEvents((prev) => [newEv, ...prev]);
    setDeviceHealth((prev) =>
      prev.map((h) =>
        h.device_id === selectedDevice.id
          ? { ...h, last_heartbeat_at: nowIso, updated_at: nowIso }
          : h
      )
    );
  };

  const handleSimulateGameSession = (gameType: GameType) => {
    if (CLOUD_MODE || !selectedDevice) return;
    const nowIso = new Date().toISOString();
    const session: GameSession =
      gameType === 'memory_match'
        ? {
            id: `sim-gs-${Date.now()}`,
            device_id: selectedDevice.id,
            session_id: `sim-mm-${Date.now()}`,
            game_type: 'memory_match',
            duration_seconds: 86,
            moves: 15,
            correct_answers: 6,
            incorrect_attempts: 2,
            highest_level: null,
            avg_response_ms: null,
            score: 90,
            completion_status: 'completed',
            played_at: nowIso,
            created_at: nowIso,
            is_simulated: true,
          }
        : {
            id: `sim-gs-${Date.now()}`,
            device_id: selectedDevice.id,
            session_id: `sim-sm-${Date.now()}`,
            game_type: 'sequence_memory',
            duration_seconds: 104,
            moves: null,
            correct_answers: 6,
            incorrect_attempts: 1,
            highest_level: 6,
            avg_response_ms: 1420,
            score: 60,
            completion_status: 'completed',
            played_at: nowIso,
            created_at: nowIso,
            is_simulated: true,
          };

    setGameSessions((prev) => [session, ...prev]);
    setEvents((prev) => [
      {
        id: `sim-game-evt-${Date.now()}`,
        device_id: selectedDevice.id,
        event_type: 'game_completed',
        confidence: null,
        detail: `Simulated ${gameType === 'memory_match' ? 'Memory Match' : 'Sequence Memory'} session completed`,
        created_at: nowIso,
        is_simulated: true,
      },
      ...prev,
    ]);
  };

  const handlePasscodeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');
      setAuthToken(data.token);
      setAuthRequired(false);
      setPasscodeInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    }
  };

  const handleSupabaseOtpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthMessage('');
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: otpErr } = await supabase.auth.signInWithOtp({
      email: emailInput.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (otpErr) {
      setAuthError(otpErr.message);
    } else {
      setAuthMessage('Check your email for the CareConnect sign-in link.');
    }
  };

  const handleSignOut = async () => {
    if (authMode === 'supabase') {
      const supabase = getSupabaseBrowserClient();
      await supabase?.auth.signOut();
    }
    setAuthToken(null);
    setAuthRequired(true);
  };

  // Caregiver Sign-in Gate (when Cloud Mode + Auth are enabled)
  if (CLOUD_MODE && authRequired) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-700 text-sm font-semibold text-white">
              CC
            </div>
            <span className="font-display text-base font-semibold text-slate-900">CareConnect</span>
          </div>

          <h1 className="mt-6 font-display text-xl font-semibold text-slate-900">
            Caregiver authentication required
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
            Sign in to access patient monitoring telemetry, fall alerts, and device diagnostics.
          </p>

          {authMode === 'supabase' ? (
            <form onSubmit={handleSupabaseOtpLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="caregiver-email" className="block text-xs font-medium text-slate-700">
                  Caregiver email address
                </label>
                <input
                  id="caregiver-email"
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="caregiver@example.com"
                  className="mt-1.5 w-full rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-md bg-teal-700 py-2 text-xs font-medium text-white hover:bg-teal-800"
              >
                Send magic sign-in link
              </button>
            </form>
          ) : (
            <form onSubmit={handlePasscodeLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="caregiver-passcode" className="block text-xs font-medium text-slate-700">
                  Caregiver access code
                </label>
                <input
                  id="caregiver-passcode"
                  type="password"
                  required
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Enter access code"
                  className="mt-1.5 w-full rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-md bg-teal-700 py-2 text-xs font-medium text-white hover:bg-teal-800"
              >
                Unlock caregiver workspace
              </button>
            </form>
          )}

          {authError && (
            <div className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {authError}
            </div>
          )}
          {authMessage && (
            <div className="mt-4 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {authMessage}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        unacknowledgedCount={openAlertsForSelected.length}
        unacknowledgedFalls={openFallCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        isCloudMode={CLOUD_MODE}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeSection={activeSection}
          devices={devices}
          selectedDeviceId={selectedDevice?.id ?? ''}
          onSelectDevice={setSelectedDeviceId}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onRefresh={() => void refreshCloudData()}
          loading={loading}
          lastUpdated={lastUpdated}
          isCloudMode={CLOUD_MODE}
          unacknowledgedCount={openAlertsForSelected.length}
          onJumpToAlerts={() => setActiveSection('fall-detection')}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8">
          {/* Explicit Demo Mode Banner */}
          {!CLOUD_MODE && (
            <div className="no-print mb-6 flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5 text-slate-600">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <div>
                  <span className="font-semibold text-slate-900">Simulated Demonstration Mode:</span>{' '}
                  All patient profiles, device statuses, alerts, and game telemetry below are simulated preview data. Configure <code className="font-mono text-slate-800">DATABASE_URL</code>, <code className="font-mono text-slate-800">DEVICE_API_KEY</code>, and <code className="font-mono text-slate-800">NEXT_PUBLIC_CLOUD_MODE=true</code> to connect real ESP32 devices.
                </div>
              </div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-amber-700 whitespace-nowrap shrink-0">
                DEMO DATA
              </span>
            </div>
          )}

          {/* Transient Network / API Error Banner */}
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
              isCloudMode={CLOUD_MODE}
              onNavigate={setActiveSection}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onSimulateEvent={handleSimulateEvent}
            />
          )}

          {activeSection === 'fall-detection' && (
            <FallDetectionView
              device={selectedDevice}
              events={events}
              acknowledgements={acknowledgements}
              nowMs={nowMs}
              isCloudMode={CLOUD_MODE}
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
              isCloudMode={CLOUD_MODE}
              onSimulateGameSession={handleSimulateGameSession}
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
              isCloudMode={CLOUD_MODE}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={settings}
              isCloudMode={CLOUD_MODE}
              onSaveSettings={handleSaveSettings}
              onSignOut={handleSignOut}
              authMode={authMode}
            />
          )}
        </main>
      </div>
    </div>
  );
}
