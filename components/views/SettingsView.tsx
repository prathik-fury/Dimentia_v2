'use client';

import { useState } from 'react';
import { Bell, Check, Shield } from 'lucide-react';
import type { CaregiverSettings } from '@/types/careconnect';

interface SettingsViewProps {
  settings: CaregiverSettings;
  isCloudMode: boolean;
  onSaveSettings: (next: CaregiverSettings) => Promise<void> | void;
  onSignOut?: () => void;
  authMode: 'supabase' | 'passcode' | 'open';
}

export function SettingsView({
  settings,
  isCloudMode,
  onSaveSettings,
  onSignOut,
  authMode,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<CaregiverSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [notifPermission, setNotifPermission] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      setDraft((prev) => ({ ...prev, browser_notifications_enabled: true }));
    } else {
      setDraft((prev) => ({ ...prev, browser_notifications_enabled: false }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    try {
      await onSaveSettings(draft);
      setSavedNotice(isCloudMode ? 'Saved to database.' : 'Applied to current demo session.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <form onSubmit={handleSave} className="rounded-lg border border-slate-200 bg-white p-6 space-y-6">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Alert thresholds &amp; heartbeat timeout
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Configure minimum confidence thresholds before acoustic or fall events trigger active caregiver alerts.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="shouting-thresh">
              Possible shouting threshold ({Math.round(draft.shouting_confidence_threshold * 100)}%)
            </label>
            <input
              id="shouting-thresh"
              type="range"
              min={0.4}
              max={0.95}
              step={0.05}
              value={draft.shouting_confidence_threshold}
              onChange={(e) =>
                setDraft({ ...draft, shouting_confidence_threshold: Number(e.target.value) })
              }
              className="mt-2 w-full accent-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="screaming-thresh">
              Possible screaming threshold ({Math.round(draft.screaming_confidence_threshold * 100)}%)
            </label>
            <input
              id="screaming-thresh"
              type="range"
              min={0.4}
              max={0.95}
              step={0.05}
              value={draft.screaming_confidence_threshold}
              onChange={(e) =>
                setDraft({ ...draft, screaming_confidence_threshold: Number(e.target.value) })
              }
              className="mt-2 w-full accent-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="fall-thresh">
              Possible fall threshold ({Math.round(draft.fall_confidence_threshold * 100)}%)
            </label>
            <input
              id="fall-thresh"
              type="range"
              min={0.5}
              max={0.95}
              step={0.05}
              value={draft.fall_confidence_threshold}
              onChange={(e) =>
                setDraft({ ...draft, fall_confidence_threshold: Number(e.target.value) })
              }
              className="mt-2 w-full accent-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="hb-timeout">
              Device offline timeout (seconds)
            </label>
            <input
              id="hb-timeout"
              type="number"
              min={15}
              max={3600}
              value={draft.heartbeat_timeout_seconds}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  heartbeat_timeout_seconds: Math.max(15, Math.min(3600, Number(e.target.value) || 90)),
                })
              }
              className="mt-1.5 w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-800"
            />
          </div>
        </div>

        {/* Browser Notification Status */}
        <div className="border-t border-slate-100 pt-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Bell className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>In-browser alert notifications</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Browser permission: <span className="font-mono font-medium">{notifPermission}</span>. External SMS, email, and mobile push delivery require configuring a dedicated notification provider on the server (currently not configured).
              </p>
            </div>
            <button
              type="button"
              onClick={handleRequestNotifications}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              {notifPermission === 'granted' ? 'Notifications enabled' : 'Enable browser alerts'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-4">
          <div className="text-xs text-emerald-700">
            {savedNotice && (
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {savedNotice}
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save settings'}
          </button>
        </div>
      </form>

      {/* Security & Integration Status */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Security, privacy &amp; session configuration
            </h3>
          </div>
          {onSignOut && authMode !== 'open' && (
            <button
              type="button"
              onClick={onSignOut}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign out
            </button>
          )}
        </div>
        <dl className="mt-4 divide-y divide-slate-100 text-xs">
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-slate-500">Operating mode</dt>
            <dd className="font-medium text-slate-800">
              {isCloudMode ? 'Cloud / PostgreSQL live sync' : 'Simulated Demo Mode'}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-slate-500">Caregiver access control</dt>
            <dd className="font-mono text-slate-700">{authMode}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-slate-500">Audio privacy guarantee</dt>
            <dd className="text-slate-700">Classification metadata only (no audio stored)</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-slate-500">Device ingestion authentication</dt>
            <dd className="text-slate-700">Server-side x-device-key verification</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
