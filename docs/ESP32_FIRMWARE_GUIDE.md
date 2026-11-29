# CareConnect ESP32 Firmware & API Integration Guide

This guide documents the V9 firmware integration with the **Dimentia_v2** CareConnect dashboard.

## 1. Authentication

All ESP32 ingestion endpoints require:
- Header: `x-device-key: <RAW_DEVICE_SECRET>`
- Header: `Content-Type: application/json`

The server supports:
1. **Shared key (`DEVICE_API_KEY`)**: Matches the Vercel environment variable and associates the request with the supplied `device_id` (or configured default).
2. **Per-device key hash**: SHA-256 lookup against `devices.device_key_hash`.

For shared-key requests, the API resolves the supplied firmware ID against `devices.id::text` and then `devices.device_code`. This supports both older text-ID databases and Supabase deployments where `devices.id` is a UUID and the ESP32 uses a readable code such as `esp32-01`. The device code must exist on the registered device row.

Configure the real Wi-Fi SSID, Wi-Fi password, device ID, and device API key in the firmware before flashing. Do not commit secrets.

## 2. Event and Fall Ingestion — `POST /api/events`

The V9 firmware posts audio classifications, movement summaries, connection events, and fall events to:

`https://dimentia-v2.vercel.app/api/events`

Supported event types used by the firmware include:
- Audio: `normal_speech`, `background_noise`, `shouting`, `screaming`
- Sensor/device: `movement`, `device_online`
- Fall: `fall_detected`, `fall_cancelled`
- Game timeline: `game_started`

### Possible fall

The ESP32 runs a prototype MPU6050 sequence using low-g, impact, orientation change, and post-impact stillness. When the on-device 10-second cancellation countdown expires, it posts:

```json
{
  "device_id": "esp32-01",
  "event_type": "fall_detected",
  "confidence": 0.9,
  "detail": "MPU6050 fall sequence confirmed; countdown not cancelled"
}
```

If the patient cancels the countdown, the firmware posts `fall_cancelled`. The CareConnect Fall Detection view lists both events; only `fall_detected` is treated as an alert.

**Safety note:** This is an experimental prototype heuristic, not a medically validated fall detector. It must not be used as the sole safety mechanism.

## 3. Edge Impulse Memory Stability and HTTPS Client Reuse

V9 initializes the Edge Impulse continuous classifier and allocates its audio slice buffer in `setup()`, before `cloudTask` starts Wi-Fi. The firmware captures `EI_CLASSIFIER_SLICE_SIZE` samples per inference step and calls `run_classifier_continuous()`. It ignores the initial partial model window so predictions are not reported until one complete sliding window has been collected.

**Important model requirement:** the exported `Dimentia_inferencing` library must have continuous inferencing enabled and define `EI_CLASSIFIER_SLICE_SIZE` and `EI_CLASSIFIER_SLICES_PER_MODEL_WINDOW`. The sketch intentionally stops compilation with a clear error if the supplied Edge Impulse export does not expose these settings; re-export the model in continuous mode rather than silently falling back to per-window inference.

All HTTPS posts share one global `WiFiClientSecure` instance, with HTTP keep-alive reuse enabled where supported by the server/client. This avoids constructing a new TLS client object for every audio, fall, or game upload. The prototype currently uses `setInsecure()`; production deployment should validate the server certificate.

## 4. MPU6050 Clone Recovery and OLED Bus Handling

The shared OLED/MPU I²C bus is set to 100 kHz. The initialization accepts `WHO_AM_I` values `0x68` and `0x74`. Each initialization/recovery explicitly writes `0x00` to `PWR_MGMT_1` (`0x6B`), waits 50 ms, then selects the X-gyro PLL and restores the filter/range registers.

A failed IMU burst read triggers immediate wake/register reinitialization and a fresh 200-sample stationary gyro-bias calibration. Repeated all-zero accelerometer/gyro register reads also trigger recovery. If immediate recovery fails, the normal background reconnect retry remains active. OLED rendering is suppressed during calibration so the display does not contend for the shared I²C bus.

The 200-sample calibration assumes the device is kept stationary. Near-zero acceleration during calibration is treated as a failed calibration, not as a valid bias estimate.

## 5. MPU6050-Driven OLED Pupil Movement

The OLED and MPU6050 share I²C on GPIO 21/22. The firmware samples the MPU6050 at a target 100 Hz, calibrates stationary gyro bias at startup/reconnect, and combines gyro integration with accelerometer tilt using a complementary filter. The filtered roll/pitch controls the pupils with a small dead-zone and eased movement. This avoids relying on gyro-only integration, which would drift.

## 6. Game Analysis — `POST /api/game-sessions`

The dashboard's **Game Analysis** view reads structured session rows from the `game_sessions` table. Game start events may appear in activity history, but final session metrics are sent to the dedicated endpoint:

`https://dimentia-v2.vercel.app/api/game-sessions`

### Memory Match example

```json
{
  "device_id": "esp32-01",
  "game_type": "memory_match",
  "session_id": "esp32-01-mm-00001234-a1b2",
  "duration_seconds": 90,
  "moves": 18,
  "correct_answers": 6,
  "incorrect_attempts": 3,
  "highest_level": null,
  "avg_response_ms": null,
  "score": null,
  "completion_status": "completed"
}
```

### Sequence Memory example

```json
{
  "device_id": "esp32-01",
  "game_type": "sequence_memory",
  "session_id": "esp32-01-sm-00005678-c3d4",
  "duration_seconds": 115,
  "moves": null,
  "correct_answers": 7,
  "incorrect_attempts": 1,
  "highest_level": 7,
  "avg_response_ms": null,
  "score": null,
  "completion_status": "abandoned"
}
```

The V9 firmware creates a unique session ID and records each session once when it is completed, lost, or exited:
- Memory Match: duration, pair matches, moves, and mismatches.
- Sequence Memory: duration, correct inputs, mistakes, and highest level reached.
- A Sequence Memory run that ends on a wrong input is recorded as `abandoned`, because the API's supported terminal statuses are `completed` and `abandoned`.
- Values not measured by the firmware (such as average response time and score) are sent as `null`, not estimated.

The firmware uses a bounded queue and retries failed HTTPS uploads, so session results do not block the OLED interaction loop.

## 7. Device Health — `POST /api/device-health`

The API also supports subsystem health reporting. The current V9 firmware reports connection/heartbeat activity through `/api/events`; explicit MPU6050, INMP441, and OLED health status reporting is a separate enhancement.

Allowed sensor status values are `connected`, `disconnected`, `not_reported`, and `error`.

## 8. Privacy

The microphone classifier sends event labels and confidence metadata only. Continuous raw audio is not recorded or uploaded by this integration.
