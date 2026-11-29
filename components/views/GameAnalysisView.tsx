'use client';

import { useMemo, useState } from 'react';
import { Code2, Gamepad2, Info, Plus } from 'lucide-react';
import type { Device, GameSession, GameType } from '@/types/careconnect';
import {
  buildDailyBuckets,
  computeMemoryMatchStats,
  computeSequenceMemoryStats,
  formatDateTime,
  formatDuration,
} from '@/lib/analytics';
import {
  HorizontalDistribution,
  StackedBarChart,
  TrendLineChart,
} from '@/components/charts/SimpleCharts';
import { StatusLabel } from '@/components/common/StatusIndicator';

interface GameAnalysisViewProps {
  device: Device | null;
  sessions: GameSession[];
  nowMs: number;
  isCloudMode: boolean;
  onSimulateGameSession?: (gameType: GameType) => void;
}

export function GameAnalysisView({
  device,
  sessions,
  nowMs,
  isCloudMode,
  onSimulateGameSession,
}: GameAnalysisViewProps) {
  const [gameFilter, setGameFilter] = useState<'all' | GameType>('all');
  const [dateRange, setDateRange] = useState<'7d' | '14d' | '30d' | 'all'>('14d');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'abandoned'>('all');
  const [showSpec, setShowSpec] = useState(false);

  const filteredSessions = useMemo(() => {
    const windowMs =
      dateRange === '7d'
        ? 7 * 86_400_000
        : dateRange === '14d'
        ? 14 * 86_400_000
        : dateRange === '30d'
        ? 30 * 86_400_000
        : Infinity;

    return sessions
      .filter((s) => !device || s.device_id === device.id)
      .filter((s) => nowMs - new Date(s.played_at).getTime() <= windowMs)
      .filter((s) => gameFilter === 'all' || s.game_type === gameFilter)
      .filter((s) => statusFilter === 'all' || s.completion_status === statusFilter)
      .sort((a, b) => new Date(b.played_at).getTime() - new Date(a.played_at).getTime());
  }, [sessions, device, dateRange, gameFilter, statusFilter, nowMs]);

  const deviceScopedAll = useMemo(() => {
    const windowMs =
      dateRange === '7d'
        ? 7 * 86_400_000
        : dateRange === '14d'
        ? 14 * 86_400_000
        : dateRange === '30d'
        ? 30 * 86_400_000
        : Infinity;

    return sessions
      .filter((s) => !device || s.device_id === device.id)
      .filter((s) => nowMs - new Date(s.played_at).getTime() <= windowMs)
      .sort((a, b) => new Date(a.played_at).getTime() - new Date(b.played_at).getTime());
  }, [sessions, device, dateRange, nowMs]);

  const mmStats = useMemo(() => computeMemoryMatchStats(deviceScopedAll), [deviceScopedAll]);
  const smStats = useMemo(() => computeSequenceMemoryStats(deviceScopedAll), [deviceScopedAll]);

  const dailyGameBuckets = useMemo(() => {
    const days = dateRange === '7d' ? 7 : 10;
    const buckets = buildDailyBuckets(days, nowMs);
    return buckets.map((b) => {
      const dayItems = deviceScopedAll.filter((s) => s.played_at.slice(0, 10) === b.key);
      return {
        label: b.label,
        values: {
          memory_match: dayItems.filter((s) => s.game_type === 'memory_match').length,
          sequence_memory: dayItems.filter((s) => s.game_type === 'sequence_memory').length,
        },
      };
    });
  }, [deviceScopedAll, dateRange, nowMs]);

  const memoryTrend = useMemo(
    () =>
      deviceScopedAll
        .filter((s) => s.game_type === 'memory_match' && s.moves !== null)
        .map((s) => ({
          label: new Date(s.played_at).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' }),
          value: s.moves!,
          meta: `${s.completion_status} · ${formatDuration(s.duration_seconds)}`,
        })),
    [deviceScopedAll]
  );

  const sequenceTrend = useMemo(
    () =>
      deviceScopedAll
        .filter((s) => s.game_type === 'sequence_memory' && s.highest_level !== null)
        .map((s) => ({
          label: new Date(s.played_at).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' }),
          value: s.highest_level!,
          meta: `${s.completion_status} · ${s.avg_response_ms ?? '—'}ms avg`,
        })),
    [deviceScopedAll]
  );

  const totalCompleted = deviceScopedAll.filter((s) => s.completion_status === 'completed').length;
  const totalAbandoned = deviceScopedAll.filter((s) => s.completion_status === 'abandoned').length;
  const avgDurationSec =
    deviceScopedAll.length > 0
      ? Math.round(deviceScopedAll.reduce((acc, s) => acc + s.duration_seconds, 0) / deviceScopedAll.length)
      : null;

  return (
    <div className="space-y-6">
      {/* Clinical & Engagement Boundary Notice */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs text-slate-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
          <div>
            <span className="font-semibold text-slate-900">Engagement &amp; Gameplay Telemetry:</span>{' '}
            Tracks ESP32 OLED Memory Match and Sequence Memory sessions only. Metrics measure gameplay participation and do not diagnose dementia or cognitive impairment.
            {!isCloudMode && ' Displayed sessions are clearly marked simulated test data.'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Date window"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as '7d' | '14d' | '30d' | 'all')}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="7d">Last 7 days</option>
            <option value="14d">Last 14 days</option>
            <option value="30d">Last 30 days</option>
            <option value="all">All sessions</option>
          </select>

          <button
            type="button"
            onClick={() => setShowSpec((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>ESP32 Telemetry API</span>
          </button>
        </div>
      </div>

      {/* Collapsible ESP32 Firmware Telemetry Spec */}
      {showSpec && (
        <section className="rounded-lg border border-slate-200 bg-slate-900 p-5 text-xs text-slate-200">
          <div className="font-display text-sm font-semibold text-white">
            ESP32 OLED Game Session Telemetry Integration
          </div>
          <p className="mt-1 text-slate-300">
            Send completed or abandoned game sessions from the ESP32 to <code className="font-mono text-teal-300">POST /api/game-sessions</code> with header <code className="font-mono text-teal-300">x-device-key</code>. Analytics are computed exclusively from stored game_sessions rows, never from heartbeat packets.
          </p>
          <pre className="mt-3 overflow-x-auto rounded border border-slate-700 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
{`POST /api/game-sessions
Content-Type: application/json
x-device-key: <DEVICE_API_KEY>

{
  "device_id": "esp32-01",
  "game_type": "memory_match",       // or "sequence_memory"
  "session_id": "esp32-01-mm-173287", // unique idempotent session id
  "duration_seconds": 90,
  "moves": 18,                        // null for sequence_memory
  "correct_answers": 6,
  "incorrect_attempts": 3,
  "highest_level": null,              // integer level for sequence_memory
  "avg_response_ms": null,            // optional ms for sequence_memory
  "score": 82,
  "completion_status": "completed"    // "completed" | "abandoned" | "in_progress"
}`}
          </pre>
        </section>
      )}

      {/* Demo / Test Session Simulator */}
      {!isCloudMode && onSimulateGameSession && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-3 text-xs">
          <span className="text-slate-600">
            <strong className="text-slate-900">Test Session Generator (Simulated):</strong> Add a sample session to test charts and filters.
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onSimulateGameSession('memory_match')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Memory Match test</span>
            </button>
            <button
              type="button"
              onClick={() => onSimulateGameSession('sequence_memory')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Sequence Memory test</span>
            </button>
          </div>
        </div>
      )}

      {/* A & B: Side-by-Side Game Analytics */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* A. Memory Match */}
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Memory Match analytics
              </h2>
              <p className="text-xs text-slate-500">Pair-matching gameplay on ESP32 OLED</p>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {mmStats.totalGames} sessions
            </span>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-slate-500">Avg moves / session</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {mmStats.avgMoves ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Successful matches</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {mmStats.totalMatches}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Avg completion time</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {formatDuration(mmStats.avgCompletionSeconds)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Completed / Abandoned</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-800 tabular-nums">
                {mmStats.completedGames} / {mmStats.abandonedGames}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Best moves</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-teal-700 tabular-nums">
                {mmStats.bestMoves !== null ? `${mmStats.bestMoves} moves` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Fastest completion</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-teal-700 tabular-nums">
                {formatDuration(mmStats.bestDurationSeconds)}
              </dd>
            </div>
          </dl>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-2 text-xs font-medium text-slate-700">Moves per session trend</div>
            <TrendLineChart
              points={memoryTrend}
              color="#0f766e"
              unit=" moves"
              invertBetter
              emptyMessage="No Memory Match sessions recorded in this range."
            />
          </div>
        </section>

        {/* B. Sequence Memory */}
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Sequence Memory analytics
              </h2>
              <p className="text-xs text-slate-500">Pattern recall progression on ESP32 OLED</p>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {smStats.totalGames} sessions
            </span>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-slate-500">Highest level reached</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {smStats.highestLevel !== null ? `Lvl ${smStats.highestLevel}` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Avg level reached</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {smStats.avgLevel ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Avg response time</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {smStats.avgResponseMs !== null ? `${smStats.avgResponseMs}ms` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Correct / Incorrect</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-800 tabular-nums">
                {smStats.totalCorrectSequences} / {smStats.totalIncorrectAttempts}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Completed / Abandoned</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-800 tabular-nums">
                {smStats.completedGames} / {smStats.abandonedGames}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Completion rate</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-teal-700 tabular-nums">
                {smStats.totalGames > 0
                  ? `${Math.round((smStats.completedGames / smStats.totalGames) * 100)}%`
                  : '—'}
              </dd>
            </div>
          </dl>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-2 text-xs font-medium text-slate-700">Level progression over time</div>
            <TrendLineChart
              points={sequenceTrend}
              color="#334155"
              unit=" lvl"
              emptyMessage="No Sequence Memory sessions recorded in this range."
            />
          </div>
        </section>
      </div>

      {/* C. Participation & Completion Overview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Daily &amp; weekly gaming participation
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Session frequency across both OLED games
          </p>
          <div className="mt-4">
            <StackedBarChart
              data={dailyGameBuckets}
              series={[
                { key: 'memory_match', label: 'Memory Match', color: '#0f766e' },
                { key: 'sequence_memory', label: 'Sequence Memory', color: '#475569' },
              ]}
              emptyMessage="No game sessions logged in this period."
            />
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Completion &amp; session duration
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Average session length:{' '}
            <span className="font-mono font-medium text-slate-800">
              {formatDuration(avgDurationSec)}
            </span>
          </p>
          <div className="mt-5">
            <HorizontalDistribution
              items={[
                { label: 'Completed sessions', count: totalCompleted, color: '#16a34a' },
                { label: 'Abandoned sessions', count: totalAbandoned, color: '#d97706' },
              ]}
            />
          </div>
        </section>
      </div>

      {/* D. Session History Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Game session history
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Individual OLED sessions recorded for {device?.patient_name || 'patient'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filter by game"
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value as 'all' | GameType)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
            >
              <option value="all">All games</option>
              <option value="memory_match">Memory Match</option>
              <option value="sequence_memory">Sequence Memory</option>
            </select>

            <select
              aria-label="Filter by completion status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'completed' | 'abandoned')}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="abandoned">Abandoned</option>
            </select>
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Gamepad2 className="h-7 w-7 text-slate-300" aria-hidden="true" />
            <p className="mt-2 text-xs font-medium text-slate-700">No game sessions recorded</p>
            <p className="mt-1 text-xs text-slate-500">
              Sessions appear once the ESP32 transmits results to /api/game-sessions.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="px-5 py-2.5 font-medium">Game</th>
                  <th className="px-4 py-2.5 font-medium">Session date</th>
                  <th className="px-4 py-2.5 font-medium text-right">Duration</th>
                  <th className="px-4 py-2.5 font-medium text-right">Moves</th>
                  <th className="px-4 py-2.5 font-medium text-right">Correct</th>
                  <th className="px-4 py-2.5 font-medium text-right">Incorrect</th>
                  <th className="px-4 py-2.5 font-medium text-right">Level reached</th>
                  <th className="px-5 py-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {s.game_type === 'memory_match' ? 'Memory Match' : 'Sequence Memory'}
                      {s.is_simulated && (
                        <span className="ml-2 text-[11px] font-normal text-amber-700">(Simulated)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateTime(s.played_at)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      {formatDuration(s.duration_seconds)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      {s.moves ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      {s.correct_answers ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      {s.incorrect_attempts ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      {s.highest_level !== null ? `Level ${s.highest_level}` : '—'}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <StatusLabel
                        tone={s.completion_status === 'completed' ? 'nominal' : 'warning'}
                        label={s.completion_status === 'completed' ? 'Completed' : 'Abandoned'}
                        icon={s.completion_status === 'completed' ? 'check' : 'warning'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
