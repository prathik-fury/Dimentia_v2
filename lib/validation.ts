import type { EventType, GameCompletionStatus, GameType, SensorHealthState } from '@/types/careconnect';

export interface EventPayload {
  device_id?: string;
  event_type: EventType;
  confidence: number | null;
  detail: string;
  metadata?: Record<string, unknown>;
  firmware_version?: string;
  wifi_rssi?: number;
  uptime_seconds?: number;
}

export interface GameSessionPayload {
  device_id?: string;
  game_type: GameType;
  session_id: string;
  duration_seconds: number;
  moves: number | null;
  correct_answers: number | null;
  incorrect_attempts: number | null;
  highest_level: number | null;
  avg_response_ms: number | null;
  score: number | null;
  completion_status: GameCompletionStatus;
  played_at?: string;
}

export interface AcknowledgePayload {
  event_id: string | number;
  device_id: string;
  status: 'acknowledged' | 'false_alarm' | 'resolved';
  note: string;
  caregiver_label?: string;
}

export interface DeviceHealthPayload {
  device_id?: string;
  firmware_version?: string | null;
  wifi_rssi?: number | null;
  uptime_seconds?: number | null;
  mpu6050_status?: SensorHealthState;
  inmp441_status?: SensorHealthState;
  oled_status?: SensorHealthState;
}

export interface SettingsPayload {
  shouting_confidence_threshold: number;
  screaming_confidence_threshold: number;
  fall_confidence_threshold: number;
  heartbeat_timeout_seconds: number;
  browser_notifications_enabled: boolean;
}

const VALID_EVENT_TYPES: EventType[] = [
  'normal_speech',
  'background_noise',
  'shouting',
  'screaming',
  'movement',
  'emergency',
  'device_online',
  'device_offline',
  'fall_detected',
  'fall_cancelled',
  'device_heartbeat',
  'game_started',
  'game_completed',
];

const VALID_GAME_TYPES: GameType[] = ['memory_match', 'sequence_memory'];
const VALID_COMPLETION_STATUS: GameCompletionStatus[] = ['completed', 'abandoned', 'in_progress'];
const VALID_SENSOR_STATES: SensorHealthState[] = ['connected', 'disconnected', 'not_reported', 'error'];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown, max = 1_000_000): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
}

export function validateEventPayload(value: unknown): EventPayload | null {
  if (!isPlainObject(value)) return null;
  if (typeof value.event_type !== 'string' || !VALID_EVENT_TYPES.includes(value.event_type as EventType)) {
    return null;
  }

  if (
    value.confidence !== undefined &&
    value.confidence !== null &&
    (typeof value.confidence !== 'number' || !Number.isFinite(value.confidence) || value.confidence < 0 || value.confidence > 1)
  ) {
    return null;
  }

  if (value.detail !== undefined && (typeof value.detail !== 'string' || value.detail.length > 500)) {
    return null;
  }

  if (value.device_id !== undefined && (typeof value.device_id !== 'string' || value.device_id.length > 100)) {
    return null;
  }

  if (value.firmware_version !== undefined && (typeof value.firmware_version !== 'string' || value.firmware_version.length > 64)) {
    return null;
  }

  if (
    value.wifi_rssi !== undefined &&
    (typeof value.wifi_rssi !== 'number' || !Number.isFinite(value.wifi_rssi) || value.wifi_rssi < -120 || value.wifi_rssi > 0)
  ) {
    return null;
  }

  if (value.uptime_seconds !== undefined && !isNonNegativeInt(value.uptime_seconds, 100_000_000)) {
    return null;
  }

  const metadata = isPlainObject(value.metadata) ? value.metadata : undefined;
  if (metadata && JSON.stringify(metadata).length > 2048) {
    return null;
  }

  return {
    device_id: typeof value.device_id === 'string' && value.device_id.trim() ? value.device_id.trim() : undefined,
    event_type: value.event_type as EventType,
    confidence: typeof value.confidence === 'number' ? value.confidence : null,
    detail: typeof value.detail === 'string' ? value.detail.trim() : '',
    metadata,
    firmware_version: typeof value.firmware_version === 'string' ? value.firmware_version.trim() : undefined,
    wifi_rssi: typeof value.wifi_rssi === 'number' ? Math.round(value.wifi_rssi) : undefined,
    uptime_seconds: typeof value.uptime_seconds === 'number' ? value.uptime_seconds : undefined,
  };
}

// Backward-compatible export preserving original function signature
export const z = validateEventPayload;

export function validateGameSessionPayload(value: unknown): GameSessionPayload | null {
  if (!isPlainObject(value)) return null;
  if (typeof value.game_type !== 'string' || !VALID_GAME_TYPES.includes(value.game_type as GameType)) return null;
  if (typeof value.session_id !== 'string' || value.session_id.trim().length < 3 || value.session_id.length > 120) return null;
  if (!isNonNegativeInt(value.duration_seconds, 86400)) return null;
  if (typeof value.completion_status !== 'string' || !VALID_COMPLETION_STATUS.includes(value.completion_status as GameCompletionStatus)) {
    return null;
  }

  const nullableInt = (v: unknown, max = 100_000): number | null | undefined => {
    if (v === undefined || v === null) return null;
    if (isNonNegativeInt(v, max)) return v;
    return undefined;
  };

  const moves = nullableInt(value.moves);
  const correct = nullableInt(value.correct_answers);
  const incorrect = nullableInt(value.incorrect_attempts);
  const level = nullableInt(value.highest_level, 1000);
  const avgMs = nullableInt(value.avg_response_ms, 600_000);
  const score = value.score === undefined || value.score === null ? null : typeof value.score === 'number' && Number.isFinite(value.score) ? Math.round(value.score) : undefined;

  if ([moves, correct, incorrect, level, avgMs, score].some((item) => item === undefined)) {
    return null;
  }

  let playedAt: string | undefined;
  if (value.played_at !== undefined) {
    if (typeof value.played_at !== 'string' || Number.isNaN(Date.parse(value.played_at))) return null;
    playedAt = new Date(value.played_at).toISOString();
  }

  return {
    device_id: typeof value.device_id === 'string' && value.device_id.trim() ? value.device_id.trim() : undefined,
    game_type: value.game_type as GameType,
    session_id: value.session_id.trim(),
    duration_seconds: value.duration_seconds,
    moves: moves ?? null,
    correct_answers: correct ?? null,
    incorrect_attempts: incorrect ?? null,
    highest_level: level ?? null,
    avg_response_ms: avgMs ?? null,
    score: score ?? null,
    completion_status: value.completion_status as GameCompletionStatus,
    played_at: playedAt,
  };
}

export interface BulkAcknowledgePayload {
  event_ids: (string | number)[];
  status: 'acknowledged' | 'false_alarm' | 'resolved';
  note: string;
  caregiver_label?: string;
}

export function validateAcknowledgePayload(value: unknown): AcknowledgePayload | null {
  if (!isPlainObject(value)) return null;
  if (typeof value.event_id !== 'string' && typeof value.event_id !== 'number') return null;
  if (typeof value.device_id !== 'string' || !value.device_id.trim() || value.device_id.length > 100) return null;
  if (value.status !== 'acknowledged' && value.status !== 'false_alarm' && value.status !== 'resolved') return null;
  if (value.note !== undefined && (typeof value.note !== 'string' || value.note.length > 600)) return null;
  if (value.caregiver_label !== undefined && (typeof value.caregiver_label !== 'string' || value.caregiver_label.length > 100)) return null;

  return {
    event_id: value.event_id,
    device_id: value.device_id.trim(),
    status: value.status,
    note: typeof value.note === 'string' ? value.note.trim() : '',
    caregiver_label: typeof value.caregiver_label === 'string' && value.caregiver_label.trim() ? value.caregiver_label.trim() : undefined,
  };
}

export function validateBulkAcknowledgePayload(value: unknown): BulkAcknowledgePayload | null {
  if (!isPlainObject(value)) return null;
  if (!Array.isArray(value.event_ids) || value.event_ids.length === 0 || value.event_ids.length > 300) return null;
  const ids: (string | number)[] = [];
  for (const item of value.event_ids) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      ids.push(item);
    } else if (typeof item === 'string' && item.trim().length > 0 && item.length <= 100) {
      ids.push(item.trim());
    } else {
      return null;
    }
  }
  if (value.status !== 'acknowledged' && value.status !== 'false_alarm' && value.status !== 'resolved') return null;
  if (value.note !== undefined && (typeof value.note !== 'string' || value.note.length > 600)) return null;
  if (value.caregiver_label !== undefined && (typeof value.caregiver_label !== 'string' || value.caregiver_label.length > 100)) return null;

  return {
    event_ids: ids,
    status: value.status,
    note: typeof value.note === 'string' ? value.note.trim() : '',
    caregiver_label: typeof value.caregiver_label === 'string' && value.caregiver_label.trim() ? value.caregiver_label.trim() : undefined,
  };
}

export function validateDeviceHealthPayload(value: unknown): DeviceHealthPayload | null {
  if (!isPlainObject(value)) return null;
  const checkSensor = (v: unknown): SensorHealthState | undefined => {
    if (v === undefined) return undefined;
    if (typeof v === 'string' && VALID_SENSOR_STATES.includes(v as SensorHealthState)) return v as SensorHealthState;
    return undefined;
  };

  if (value.mpu6050_status !== undefined && !checkSensor(value.mpu6050_status)) return null;
  if (value.inmp441_status !== undefined && !checkSensor(value.inmp441_status)) return null;
  if (value.oled_status !== undefined && !checkSensor(value.oled_status)) return null;
  if (value.firmware_version !== undefined && value.firmware_version !== null && (typeof value.firmware_version !== 'string' || value.firmware_version.length > 64)) return null;
  if (value.wifi_rssi !== undefined && value.wifi_rssi !== null && (typeof value.wifi_rssi !== 'number' || value.wifi_rssi < -120 || value.wifi_rssi > 0)) return null;
  if (value.uptime_seconds !== undefined && value.uptime_seconds !== null && !isNonNegativeInt(value.uptime_seconds, 100_000_000)) return null;

  return {
    device_id: typeof value.device_id === 'string' && value.device_id.trim() ? value.device_id.trim() : undefined,
    firmware_version: typeof value.firmware_version === 'string' ? value.firmware_version.trim() : value.firmware_version ?? null,
    wifi_rssi: typeof value.wifi_rssi === 'number' ? Math.round(value.wifi_rssi) : null,
    uptime_seconds: typeof value.uptime_seconds === 'number' ? value.uptime_seconds : null,
    mpu6050_status: checkSensor(value.mpu6050_status),
    inmp441_status: checkSensor(value.inmp441_status),
    oled_status: checkSensor(value.oled_status),
  };
}

export function validateSettingsPayload(value: unknown): SettingsPayload | null {
  if (!isPlainObject(value)) return null;
  const checkUnit = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0.1 && v <= 1;
  if (!checkUnit(value.shouting_confidence_threshold)) return null;
  if (!checkUnit(value.screaming_confidence_threshold)) return null;
  if (!checkUnit(value.fall_confidence_threshold)) return null;
  if (
    typeof value.heartbeat_timeout_seconds !== 'number' ||
    !Number.isInteger(value.heartbeat_timeout_seconds) ||
    value.heartbeat_timeout_seconds < 15 ||
    value.heartbeat_timeout_seconds > 3600
  ) {
    return null;
  }
  if (typeof value.browser_notifications_enabled !== 'boolean') return null;

  return {
    shouting_confidence_threshold: value.shouting_confidence_threshold,
    screaming_confidence_threshold: value.screaming_confidence_threshold,
    fall_confidence_threshold: value.fall_confidence_threshold,
    heartbeat_timeout_seconds: value.heartbeat_timeout_seconds,
    browser_notifications_enabled: value.browser_notifications_enabled,
  };
}
