# CareConnect ESP32 Firmware & API Integration Guide

This document specifies the exact HTTPS endpoints, authentication headers, and JSON payloads expected by the upgraded CareConnect platform.

---

## 1. Authentication

All ESP32 ingestion endpoints require:
- Header: `x-device-key: <RAW_DEVICE_SECRET>`
- Header: `Content-Type: application/json`

Two device authentication modes are supported simultaneously on the server:
1. **Shared Key (`DEVICE_API_KEY`)**: Matches `process.env.DEVICE_API_KEY` (32+ chars, verified via constant-time `timingSafeEqual`). Associates with `device_id` in payload or `process.env.DEVICE_ID`.
2. **Per-Device Supabase Hash (`devices.device_key_hash`)**: Computes SHA-256 of `x-device-key` and resolves the matching `devices.id` row automatically.

---

## 2. Event & Fall Ingestion (`POST /api/events`)

**Preserves 100% compatibility** with existing payloads (`normal_speech`, `background_noise`, `shouting`, `screaming`, `movement`, `emergency`, `device_online`, `device_offline`) and adds `fall_detected`, `fall_cancelled`, `device_heartbeat`, `game_started`, and `game_completed`.

### Existing Acoustic Event (Unchanged)
```json
{
  "event_type": "shouting",
  "confidence": 0.82,
  "detail": "AI acoustic event"
}
```

### Possible Fall Detection Event
Emit when the 6-stage MPU6050 heuristic completes without on-device cancellation:
```json
{
  "event_type": "fall_detected",
  "confidence": 0.91,
  "detail": "Possible fall detected by MPU6050 (countdown expired)"
}
```

If the patient cancels during the countdown:
```json
{
  "event_type": "fall_cancelled",
  "confidence": 0.68,
  "detail": "Patient cancelled fall countdown on device"
}
```

### Periodic Heartbeat (`device_heartbeat` or `device_online`)
Sending `device_heartbeat` every 30 seconds updates `device_health.last_heartbeat_at` without flooding the `events` activity timeline (deduplicated within 60s):
```json
{
  "event_type": "device_heartbeat",
  "firmware_version": "v1.5.0",
  "wifi_rssi": -61,
  "uptime_seconds": 3600
}
```

---

## 3. Game Session Telemetry (`POST /api/game-sessions`)

Required firmware change for **Memory Match** and **Sequence Memory**:
When a patient finishes or exits a game on the ESP32 OLED, generate a unique `session_id` (e.g., `esp32-01-mm-<millis>`) and POST:

### Memory Match Example
```json
{
  "device_id": "esp32-01",
  "game_type": "memory_match",
  "session_id": "esp32-01-mm-1732872000",
  "duration_seconds": 90,
  "moves": 18,
  "correct_answers": 6,
  "incorrect_attempts": 3,
  "highest_level": null,
  "avg_response_ms": null,
  "score": 82,
  "completion_status": "completed"
}
```

### Sequence Memory Example
```json
{
  "device_id": "esp32-01",
  "game_type": "sequence_memory",
  "session_id": "esp32-01-sm-1732872400",
  "duration_seconds": 115,
  "moves": null,
  "correct_answers": 7,
  "incorrect_attempts": 1,
  "highest_level": 7,
  "avg_response_ms": 1450,
  "score": 70,
  "completion_status": "completed"
}
```

`completion_status` accepts `"completed"`, `"abandoned"`, or `"in_progress"`.

---

## 4. Hardware Subsystem Health (`POST /api/device-health`)

CareConnect never assumes peripheral sensors are working just because the ESP32 is online. To replace `"Not reported"` statuses in **Device Management**, run periodic I2C/I2S self-checks in firmware and POST every 60–120 seconds:

```json
{
  "device_id": "esp32-01",
  "firmware_version": "v1.5.0",
  "wifi_rssi": -59,
  "uptime_seconds": 7200,
  "mpu6050_status": "connected",
  "inmp441_status": "connected",
  "oled_status": "connected"
}
```

Allowed sensor status values: `"connected"`, `"disconnected"`, `"not_reported"`, `"error"`.
