# Field App API Contract

The field app (`public/field/`) is finished on the phone side and is tested against an in-memory stub (`tests/field/stub-server.mjs`). The real server routes must follow this contract. Whoever builds them: the stub is the working reference, and `npm run test:field` must still pass against it.

All routes require a signed-in staff session (cookie). All `POST` and `PUT` calls carry `X-CSRF-Token`, the value returned by `GET /api/field/lookups`.

## Why `client_id` Matters

Every entry has a `client_id` (a UUID made on the phone). If the signal drops after the server saved an entry but before the phone heard the answer, the phone sends it again. The server **must** treat a repeat of the same `client_id` as "already have it": return `200` with the same `server_id`, and create nothing new. Put a `UNIQUE` constraint on `client_id` and use `INSERT ... ON CONFLICT (client_id) DO NOTHING`, then select the row. The same rule applies to photos by `client_photo_id`.

## Routes

### `GET /api/field/lookups`
`200` `{ "projects": [{ "id": 1, "name": "..." }], "businesses": [{ "id": 1, "name": "..." }], "csrf": "<token>" }`
`401` when not signed in. The phone caches this for offline use.

### `POST /api/field/entries`
Body (JSON):

```json
{
  "client_id": "uuid",
  "target": "project:1",
  "pillar": "education | basic_human_needs | job_creation",
  "entry_type": "visit | people_served | business_metrics | story",
  "entry_date": "2026-12-01",
  "location": { "lat": -9.4333, "lng": 159.95, "accuracy": 12 },
  "location_missing": false,
  "metrics": { "people_served": 4 },
  "note": "text",
  "consent": { "recorded": true, "names": "Mary and John", "includes_child": false, "guardian_consent": false },
  "photo_count": 1,
  "recorded_at": "2026-12-01T03:12:00.000Z"
}
```

Responses: `201` created, `200` already had it (same `client_id`), both `{ "server_id": 12 }`. `400`/`422` `{ "error": "..." }` when invalid (the phone marks the entry "Needs Fixing"). `401` not signed in. `403` bad CSRF token. `409` the record changed on the server (reserved for edits). `5xx` the phone retries later.

The server must **re-validate everything** (the phone's checks are a convenience, not security): enums, number ranges, consent rules (photos or a story need `consent.recorded` and names; a child needs guardian consent), date. "Recorded by" comes from the session, never from the body. New entries start with review status `pending`.

### `PUT /api/field/entries/:client_id/photos/:client_photo_id`
Body: raw JPEG bytes, `Content-Type: image/jpeg`. `404` if the entry has not been synced yet (the phone retries). `200`/`201` when stored (idempotent). Check magic bytes (`FF D8 FF`), cap the size (phones send about 150 KB; reject over 1 MB), and store in **S3** under a random key, never on the instance disk.

## Not Built Yet (Known Gaps)

- **Editing an existing record and conflict choice.** The brief wants: if two people edit the same record before syncing, staff see both versions and choose. The phone already stores `conflict` status and the server contract reserves `409` plus a `base_version`, but there is no edit screen yet.
- **Signing in from the field app.** Today the app expects a session cookie from the admin login. Needs a sign-in screen that works from `/field/`, and a plan for sessions that expire while a phone is offline (entries stay queued; the app asks to sign in again).
- **Background Sync.** Sync runs when the app is open (on load, on reconnect, every 30 seconds, and the Send Now button). The browser Background Sync API could also send while the app is closed, but it only works on some browsers.
- **PNG icons** for the install prompt, and a real SRCA logo.
- **Real-phone testing** on a low-cost Android.
