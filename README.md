# CareConnect – AI-Powered Patient Monitoring & Caregiver Assistance System

CareConnect is a Next.js 15 caregiver monitoring platform designed for ESP32-based patient assistance wearables with MPU6050 fall/motion sensing, INMP441 + Edge Impulse acoustic classification, and local OLED Memory Match and Sequence Memory games.

## Architecture

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend API**: Next.js Node.js API routes (`/api/events`, `/api/game-sessions`, `/api/alerts/acknowledge`, `/api/device-health`, `/api/settings`, `/api/auth/session`, `/api/health`)
- **Database**: PostgreSQL via `pg` (`DATABASE_URL` — compatible with Supabase Postgres or Neon) + Row Level Security schema in `supabase-schema.sql` and backward-compatible migration in `migrations/001_careconnect_upgrade.sql`
- **Authentication**: Optional Supabase Auth (`NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`) or Caregiver Access Code (`CAREGIVER_ACCESS_CODE`)

## Navigation & Capabilities

1. **Overview**: Patient status, device online/offline state, last heartbeat, unacknowledged alert triage, recent activity, today's games, and simulated demo tools (in Demo Mode).
2. **Fall Detection**: Experimental 6-stage MPU6050 fall-detection sequence reference, unresolved alert queue, caregiver acknowledgement / false-alarm / resolution workflow, response time calculation, and audit history.
3. **Audio Intelligence**: INMP441 + Edge Impulse acoustic metadata monitoring (`normal_speech`, `background_noise`, `shouting`, `screaming`), 7-day trend charts, confidence threshold filtering, and privacy-preserving metadata-only storage.
4. **Game Analysis**: Dedicated analytics for **Memory Match** and **Sequence Memory** (trends, completion rates, duration, response times, session history table, and `POST /api/game-sessions` telemetry contract).
5. **Activity History**: Chronological timeline merging device events and caregiver actions with heartbeat-spam suppression toggle and multi-axis filters.
6. **Device Management**: ESP32 connection telemetry plus explicit `Connected` / `Disconnected` / `Not reported` / `Communication error` diagnostics for MPU6050, INMP441, and OLED.
7. **Reports**: Daily, weekly, and custom-range caregiver reports with missing-data disclosures, CSV download, and printable PDF layout.
8. **Settings**: Configurable alert confidence thresholds, heartbeat offline timeout, and opt-in browser notifications.

## Environment Variables

See `.env.example`:
- `DATABASE_URL` — PostgreSQL connection string (Supabase or Neon)
- `DEVICE_API_KEY` — 32+ character shared secret for ESP32 `x-device-key` header (server-only)
- `DEVICE_ID` — Default fallback device identifier (e.g., `esp32-01`)
- `NEXT_PUBLIC_CLOUD_MODE` — Set `"true"` to enable live PostgreSQL sync; omit or `"false"` for Demo Mode
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` — Optional Supabase Auth & RLS
- `CAREGIVER_ACCESS_CODE`, `APP_SESSION_SECRET` — Optional passcode gate when Supabase Auth is not enabled

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Without `NEXT_PUBLIC_CLOUD_MODE=true`, CareConnect runs in **Demo Mode** with clearly labeled simulated patient and telemetry records.

## Database Setup & Migration

- **New Supabase project**: Run `supabase-schema.sql` in the Supabase SQL Editor.
- **Existing v1 CareConnect database**: Run `migrations/001_careconnect_upgrade.sql` to preserve existing `devices` and `events` records while adding `alert_acknowledgements`, `game_sessions`, `device_health`, and `caregiver_settings`.

## ESP32 Firmware Integration

See `docs/ESP32_FIRMWARE_GUIDE.md` for full payload specifications for `POST /api/events`, `POST /api/game-sessions`, and `POST /api/device-health`.
