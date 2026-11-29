import type {
  AlertAcknowledgement,
  AlertWorkflowStatus,
  CaregiverSettings,
  DeviceHealthRecord,
  EventType,
  GameSession,
  MemoryMatchStats,
  MonitorEvent,
  SequenceMemoryStats,
} from '@/types/careconnect';

export const EVENT_LABELS: Record<EventType, string> = {
  normal_speech: 'Normal speech',
  background_noise: 'Background noise',
  shouting: 'Possible shouting detected',
  screaming: 'Possible screaming detected',
  movement: 'Movement detected',
  emergency: 'Emergency button pressed',
  device_online: 'Device connected',
  device_offline: 'Device disconnected',
  fall_detected: 'Possible fall detected',
  fall_cancelled: 'Fall countdown cancelled',
  device_heartbeat: 'Device heartbeat',
  game_started: 'Game session started',
  game_completed: 'Game session completed',
};

export const ALERT_EVENT_TYPES: EventType[] = ['fall_detected', 'screaming', 'shouting', 'emergency'];
export const AUDIO_EVENT_TYPES: EventType[] = ['normal_speech', 'background_noise', 'shouting', 'screaming'];

export function isAlertEvent(event: MonitorEvent, settings: CaregiverSettings): boolean {
  if (event.event_type === 'emergency') return true;
  if (event.event_type === 'fall_detected') {
    return event.confidence === null || event.confidence >= settings.fall_confidence_threshold;
  }
  if (event.event_type === 'screaming') {
    return event.confidence === null || event.confidence >= settings.screaming_confidence_threshold;
  }
  if (event.event_type === 'shouting') {
    return event.confidence === null || event.confidence >= settings.shouting_confidence_threshold;
  }
  return false;
}

export function getAlertStatus(
  eventId: string | number,
  acknowledgements: AlertAcknowledgement[]
): { status: AlertWorkflowStatus; latestAck: AlertAcknowledgement | null } {
  const matching = acknowledgements
    .filter((a) => String(a.event_id) === String(eventId))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  if (matching.length === 0) {
    return { status: 'unacknowledged', latestAck: null };
  }
  return { status: matching[0].status, latestAck: matching[0] };
}

export function getLastHeartbeatTimestamp(
  deviceId: string,
  events: MonitorEvent[],
  healthRecords: DeviceHealthRecord[]
): string | null {
  const health = healthRecords.find((h) => h.device_id === deviceId);
  const latestEvent = events
    .filter((e) => e.device_id === deviceId && e.event_type !== 'device_offline')
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

  const hTime = health?.last_heartbeat_at ? new Date(health.last_heartbeat_at).getTime() : 0;
  const eTime = latestEvent ? new Date(latestEvent.created_at).getTime() : 0;

  if (hTime === 0 && eTime === 0) return null;
  return hTime >= eTime ? health!.last_heartbeat_at : latestEvent!.created_at;
}

export function isDeviceOnline(
  deviceId: string,
  events: MonitorEvent[],
  healthRecords: DeviceHealthRecord[],
  timeoutSeconds: number,
  nowMs: number
): boolean {
  const latestEvent = events
    .filter((e) => e.device_id === deviceId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

  if (latestEvent?.event_type === 'device_offline') {
    const health = healthRecords.find((h) => h.device_id === deviceId);
    const hTime = health?.last_heartbeat_at ? new Date(health.last_heartbeat_at).getTime() : 0;
    const offTime = new Date(latestEvent.created_at).getTime();
    if (offTime >= hTime) return false;
  }

  const lastBeat = getLastHeartbeatTimestamp(deviceId, events, healthRecords);
  if (!lastBeat) return false;
  const elapsedSeconds = (nowMs - new Date(lastBeat).getTime()) / 1000;
  return elapsedSeconds <= timeoutSeconds;
}

export function computeMemoryMatchStats(sessions: GameSession[]): MemoryMatchStats {
  const mm = sessions.filter((s) => s.game_type === 'memory_match');
  const completed = mm.filter((s) => s.completion_status === 'completed');
  const abandoned = mm.filter((s) => s.completion_status === 'abandoned');

  const movesArr = mm.map((s) => s.moves).filter((v): v is number => v !== null);
  const completedMovesArr = completed.map((s) => s.moves).filter((v): v is number => v !== null);
  const completedDurArr = completed.map((s) => s.duration_seconds);

  const avgMoves = movesArr.length > 0 ? Number((movesArr.reduce((a, b) => a + b, 0) / movesArr.length).toFixed(1)) : null;
  const avgCompletionSeconds =
    completedDurArr.length > 0
      ? Math.round(completedDurArr.reduce((a, b) => a + b, 0) / completedDurArr.length)
      : null;

  return {
    totalGames: mm.length,
    completedGames: completed.length,
    abandonedGames: abandoned.length,
    avgMoves,
    totalMatches: mm.reduce((acc, s) => acc + (s.correct_answers ?? 0), 0),
    avgCompletionSeconds,
    bestMoves: completedMovesArr.length > 0 ? Math.min(...completedMovesArr) : null,
    bestDurationSeconds: completedDurArr.length > 0 ? Math.min(...completedDurArr) : null,
  };
}

export function computeSequenceMemoryStats(sessions: GameSession[]): SequenceMemoryStats {
  const sm = sessions.filter((s) => s.game_type === 'sequence_memory');
  const completed = sm.filter((s) => s.completion_status === 'completed');
  const abandoned = sm.filter((s) => s.completion_status === 'abandoned');

  const levels = sm.map((s) => s.highest_level).filter((v): v is number => v !== null);
  const responseTimes = sm.map((s) => s.avg_response_ms).filter((v): v is number => v !== null);

  return {
    totalGames: sm.length,
    completedGames: completed.length,
    abandonedGames: abandoned.length,
    highestLevel: levels.length > 0 ? Math.max(...levels) : null,
    avgLevel: levels.length > 0 ? Number((levels.reduce((a, b) => a + b, 0) / levels.length).toFixed(1)) : null,
    totalCorrectSequences: sm.reduce((acc, s) => acc + (s.correct_answers ?? 0), 0),
    totalIncorrectAttempts: sm.reduce((acc, s) => acc + (s.incorrect_attempts ?? 0), 0),
    avgResponseMs:
      responseTimes.length > 0 ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length) : null,
  };
}

export function formatRelativeTime(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return 'Not recorded';
  const diffSec = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return `${diffSec}s ago`;
  const mins = Math.round(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return 'Not available';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  if (mins < 60) return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

export function buildDailyBuckets(days: number, nowMs = Date.now()): { key: string; label: string }[] {
  const result: { key: string; label: string }[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(nowMs - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' });
    result.push({ key, label });
  }
  return result;
}

export function downloadCsvFile(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const escape = (val: string | number | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replaceAll('"', '""')}"`;
  };
  const lines = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
