# REST API reference

Base URL: `https://<your-domain>`.

## Conventions

- All request bodies are JSON unless stated otherwise.
- Identifiers are UUID v4 strings.
- `deviceId` is the client-generated device identifier; `deviceToken` is the
  secret returned once at registration (or after reset).
- Errors use a single envelope:

```json
{
  "error": {
    "code": "DEVICE_NOT_FOUND",
    "message": "No device is bound to this identifier.",
    "requestId": "01J8Z3K4M5N6P7Q8R9ST0V1W2X3"
  }
}
```

`details` is added for validation failures. `requestId` echoes the incoming
`x-request-id` header when supplied.

| Status | Meaning |
| --- | --- |
| `400` | Malformed JSON or invalid request shape. |
| `401` | Missing or invalid credential. |
| `403` | Authenticated but not permitted (banned device, binding mismatch, revoked key). |
| `404` | Resource does not exist. |
| `409` | State conflict (HWID changed, device limit reached, invalid transition). |
| `429` | Rate limit exceeded; `Retry-After` header is set. |
| `500` | Unexpected server error; details are never leaked. |

### Headers

- `x-request-id` — optional correlation identifier.
- `Authorization: Bearer <deviceToken>` — accepted by device/key endpoints.
- `Cookie: zume_device=...` — set by `/api/device/register`; alternative to the
  `Authorization` header. The header wins when both are present.

---

## Health

### `GET /api/health`

Returns service status and database reachability.

```json
{
  "ok": true,
  "service": "zume-hwid-key-system",
  "version": "1.0.0",
  "database": "ok",
  "time": "2026-12-14T09:00:00.000Z"
}
```

`503` with `"database": "unavailable"` when PostgreSQL cannot be reached.

---

## Devices

### `POST /api/device/register`

```json
{
  "deviceId": "f1c2…",
  "hwid": "android:…",
  "platform": "android",
  "appId": "…",
  "clientVersion": "3.2.0",
  "userAgent": "…"
}
```

On success:

```json
{
  "ok": true,
  "device": {
    "id": "…",
    "platform": "android",
    "app_id": "…",
    "status": "active",
    "registered_at": "…",
    "last_seen_at": "…"
  },
  "deviceToken": "…",
  "tokenType": "Bearer"
}
```

`deviceToken` is returned **only** on creation. Re-registering an existing
device with the same HWID returns the device metadata without a token. Registering
with a changed HWID returns `409` (`HWID_CHANGED`); an administrator must call
`/api/admin/devices/reset`.

### `POST /api/device/verify`

```json
{ "deviceId": "…", "deviceToken": "…" }
```

or `Authorization: Bearer <deviceToken>` plus `deviceId`. Returns the device
record and `valid: true`.

### `GET /api/device/status`

`{ "deviceId": "…", "deviceToken": "…" }`. Returns binding, status and whether a
key is currently bound.

### `POST /api/device/reset`

`{ "deviceId": "…", "deviceToken": "…" }`. Revokes the bound key, clears
`key_id`, and returns a fresh `deviceToken`.

---

## Keys

### `GET /api/key/status?deviceId=<uuid>`

Device token supplied via `Authorization: Bearer` or the `zume_device` cookie.

```json
{
  "ok": true,
  "key": {
    "id": "…",
    "status": "active",
    "keyHint": "ZUME-••••",
    "createdAt": "…",
    "activatedAt": "…",
    "expiresAt": "…",
    "remainingMs": 431_999_000
  }
}
```

Plaintext is never included in status responses.

### `POST /api/key/activate`

`{ "key": "…", "deviceId": "…", "deviceToken": "…" }`.

Activates a pending key. If the application requires checkpoints, the key must
already have been issued through a completed checkpoint session. Returns the
key id, status, `activatedAt` and `expiresAt`; the plaintext key is not repeated
in this response.

### `POST /api/key/refresh`

`{ "key": "…", "deviceId": "…", "deviceToken": "…", "reason": "…" }`. Extends an
active key by the application's refresh window. Returns `keyId`, `status`,
`expiresAt` and `remainingMs`.

### `POST /api/key/revoke`

`{ "key": "…", "deviceId": "…", "deviceToken": "…", "reason": "…" }`. Revokes the
key and records the transition in `key_history`.

### `POST /api/key/verify`

`{ "key": "…", "deviceId": "…", "deviceToken": "…" }` or
`Authorization: Bearer <deviceToken>`. Confirms that a key belongs to the
calling device and is active. Returns `{ "valid": true, "status", "keyId",
"expiresAt", "remainingMs", "deviceId" }`; revoked, expired or mismatched keys
return `403`.

### `GET /api/key/history`

`?deviceId=<uuid>` plus `deviceToken` (header or query `deviceToken`). Returns up
to 100 `key_history` rows:

```json
{
  "ok": true,
  "history": [
    {
      "id": "…",
      "key_id": "…",
      "event": "activated",
      "success": true,
      "created_at": "…"
    }
  ]
}
```

---

## Checkpoints

### `POST /api/checkpoint/create`

`{ "deviceId": "…", "appId": "…" }`.

If the device already holds a valid key, returns:

```json
{
  "ok": true,
  "alreadyHasKey": true,
  "key": { "id": "…", "status": "active", "expiresAt": "…" }
}
```

Otherwise returns a session:

```json
{
  "ok": true,
  "sessionId": "…",
  "steps": [
    { "id": "…", "order": 1, "title": "Verify email", "description": "…" }
  ],
  "expiresAt": "…",
  "redirectUrl": "/checkpoint/<sessionId>"
}
```

The session is tracked with a short-lived `zume_checkpoint` cookie.

### `POST /api/checkpoint/complete`

`{ "sessionId": "…", "deviceId": "…", "clientNonce": "…" }`. Requires the
`zume_checkpoint` cookie. Completes every required checkpoint in the session,
writes one `checkpoint_completions` row per checkpoint sharing a one-time token
hash, clears the cookie, and returns:

```json
{
  "ok": true,
  "keyStatus": "active",
  "remainingMs": 86_399_000,
  "completedCheckpoints": ["checkpoint-uuid-1", "checkpoint-uuid-2"]
}
```

A client-sent "success" flag is never trusted; completion is determined by
server-side checkpoint state and session metadata.

### `POST /api/checkpoint/status`

`{ "sessionId": "…", "deviceId": "…" }`. Returns completed checkpoint ids,
remaining steps and `expiresAt`.

### `POST /api/checkpoint/verify`

`{ "sessionId": "…", "deviceId": "…" }`. Confirms the session is complete and
unexpired; returns `verified: true` and the completion timestamp.

---

## Admin API

All admin endpoints require a valid Supabase Auth session. Requests without a
session return `401`; authenticated non-admins return `403`.

### Keys

- `GET /api/admin/keys` — paginated keys with filters `status`, `applicationId`,
  `deviceId`, `search`, `page`, `pageSize`.
- `POST /api/admin/keys/create` — create an unclaimed key for an application.
  Returns plaintext once.
- `POST /api/admin/keys/revoke` — `{ "keyId", "reason" }`.
- `POST /api/admin/keys/extend` — `{ "keyId", "expiresAt" }`.
- `POST /api/admin/keys/delete` — soft delete; never removes audit history.
- `GET /api/admin/keys/export` — CSV export of keys and ownership.
- `GET /api/admin/keys/[keyId]/history` — lifecycle events for one key.

### Applications

- `GET /api/admin/apps` — list applications.
- `POST /api/admin/apps` — create `{ "name", "slug", "keyPrefix", "keyLength",
  "keyExpiryHours", "refreshWindowHours", "checkpointRequired",
  "deviceLimit", "requireCheckpoints", "requireHardwareBinding",
  "webhookUrl" }`.
- `PATCH /api/admin/apps/[appId]` — update settings.
- `DELETE /api/admin/apps/[appId]` — archive an application; existing keys keep
  working until revoked.

### Devices

- `GET /api/admin/devices` — paginated, filterable by status.
- `POST /api/admin/devices/ban` — `{ "deviceId", "reason" }`.
- `POST /api/admin/devices/unban` — `{ "deviceId" }`.
- `POST /api/admin/devices/reset` — `{ "deviceId" }`; revokes the key and clears
  the binding.
- `GET /api/admin/devices/[deviceId]/history` — device audit trail.
- `POST /api/admin/devices/[deviceId]/revoke-key` — revokes the bound key and
  records the action.

### Checkpoints

- `GET /api/admin/checkpoints` — list checkpoints, optionally scoped to an
  application.
- `POST /api/admin/checkpoints` — create a checkpoint.
- `PATCH /api/admin/checkpoints/[checkpointId]` — update title/description/
  required flag.
- `DELETE /api/admin/checkpoints/[checkpointId]` — remove a checkpoint.
- `POST /api/admin/checkpoints/reorder` — `{ "checkpointIds": [...] }`.
- `GET /api/admin/checkpoints/analytics` — completion rates per checkpoint.

### Analytics and logs

- `GET /api/admin/statistics` — aggregate counters.
- `GET /api/admin/analytics?days=30` — time series and totals.
- `GET /api/admin/logs` — authentication and lifecycle logs.
- `GET /api/admin/action-logs` — administrator actions.
- `GET /api/admin/api-usage` — recent API request telemetry.

### API clients and webhooks

- `GET /api/admin/api-clients` — list machine clients.
- `POST /api/admin/api-clients/create` — returns `clientId` and `secret` once.
- `PATCH /api/admin/api-clients/[clientId]` — update scopes/status.
- `DELETE /api/admin/api-clients/[clientId]` — revoke.
- `GET /api/admin/webhooks` — list endpoints.
- `POST /api/admin/webhooks/create` — register an HTTPS endpoint.
- `PATCH /api/admin/webhooks/[webhookId]` — update URL/events/active.
- `DELETE /api/admin/webhooks/[webhookId]` — remove.
- `POST /api/admin/webhooks/[webhookId]/test` — send a test delivery.

---

## Webhook payload

Deliveries include `X-Zume-Signature: sha256=<hex>` computed with a per-webhook
secret over the raw JSON body.

```json
{
  "id": "evt_…",
  "type": "key.activated",
  "created_at": "…",
  "data": {
    "key_id": "…",
    "application_id": "…",
    "device_id": "…"
  }
}
```

Failed deliveries are retried with exponential backoff; the attempt count and
last status are stored on `webhook_events`.
