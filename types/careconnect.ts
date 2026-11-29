export type NavSection =
  | 'overview'
  | 'fall-detection'
  | 'audio-intelligence'
  | 'game-analysis'
  | 'activity-history'
  | 'device-management'
  | 'reports'
  | 'settings';

export type EventType =
  | 'normal_speech'
  | 'background_noise'
  | 'shouting'
  | 'screaming'
  | 'movement'
  | 'emergency'
  | 'device_online'
  | 'device_offline'
  | 'fall_detected'
  | 'fall_cancelled'
  | 'device_heartbeat'
  | 'game_started'
  | 'game_completed';

export type AlertWorkflowStatus = 'unacknowledged' | 'acknowledged' | 'false_alarm' | 'resolved';

export type SensorHealthState = 'connected' | 'disconnected' | 'not_reported' | 'error';

export type GameType = 'memory_match' | 'sequence_memory';

export type GameCompletionStatus = 'completed' | 'abandoned' | 'in_progress';

export interface Device {
  id: string;
  name: string;
  patient_name: string;
  device_code?: string | null;
  created_at: string;
}

export interface MonitorEvent {
  id: string | number;
  device_id: string;
  event_type: EventType;
  confidence: number | null;
  detail: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface AlertAcknowledgement {
  id: string | number;
  event_id: string | number;
  device_id: string;
  status: Exclude<AlertWorkflowStatus, 'unacknowledged'>;
  caregiver_label: string;
  note: string;
  response_time_seconds: number | null;
  created_at: string;
}

export interface GameSession {
  id: string;
  device_id: string;
  session_id: string;
  game_type: GameType;
  duration_seconds: number;
  moves: number | null;
  correct_answers: number | null;
  incorrect_attempts: number | null;
  highest_level: number | null;
  avg_response_ms: number | null;
  score: number | null;
  completion_status: GameCompletionStatus;
  played_at: string;
  created_at: string;
}

export interface DeviceHealthRecord {
  device_id: string;
  last_heartbeat_at: string | null;
  firmware_version: string | null;
  wifi_rssi: number | null;
  uptime_seconds: number | null;
  mpu6050_status: SensorHealthState;
  mpu6050_checked_at: string | null;
  inmp441_status: SensorHealthState;
  inmp441_checked_at: string | null;
  oled_status: SensorHealthState;
  oled_checked_at: string | null;
  updated_at: string;
}

export interface CaregiverSettings {
  shouting_confidence_threshold: number;
  screaming_confidence_threshold: number;
  fall_confidence_threshold: number;
  heartbeat_timeout_seconds: number;
  browser_notifications_enabled: boolean;
}

export const DEFAULT_SETTINGS: CaregiverSettings = {
  shouting_confidence_threshold: 0.7,
  screaming_confidence_threshold: 0.65,
  fall_confidence_threshold: 0.75,
  heartbeat_timeout_seconds: 90,
  browser_notifications_enabled: false,
};

export interface MemoryMatchStats {
  totalGames: number;
  completedGames: number;
  abandonedGames: number;
  avgMoves: number | null;
  totalMatches: number;
  avgCompletionSeconds: number | null;
  bestMoves: number | null;
  bestDurationSeconds: number | null;
}

export interface SequenceMemoryStats {
  totalGames: number;
  completedGames: number;
  abandonedGames: number;
  highestLevel: number | null;
  avgLevel: number | null;
  totalCorrectSequences: number;
  totalIncorrectAttempts: number;
  avgResponseMs: number | null;
}
