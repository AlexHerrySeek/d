# REST API Reference

Base URL: `https://<host>` (HTTPS required; plaintext is rejected unless
`ENFORCE_HTTPS=false` is explicitly configured outside production).

A machine-readable OpenAPI document is available at `/openapi.json` (and browsable at `/docs`).

All request and response bodies are UTF-8 JSON. Unknown fields are rejected
(`extra="forbid"`) so a typo fails loudly instead of being ignored.

## 1. Overview

The API implements three separate concerns:

| Concern | Endpoints | Credential |
| --- | --- | --- |
| Device registration | `POST /api/device/register`, `/challenge`, `/verify`, `GET /api/device/info` | Challenge signature, then a bearer token |
| Key lifecycle | `/api/key/generate`, `/activate`, `/verify`, `/refresh`, `/revoke`, `GET /api/key/status` | Bearer token + per-request signature |
| Administration | `/api/admin/login`, `/keys*`, `/devices*`, `/audit`, `/stats` | Admin bearer token |

The server is the sole authority on key validity. Clients may display a key's
status, but only the server decides whether a key is active, expired, or revoked.

## 2. Key format

Default format: four Crockford-Base32 groups of four characters,
`XXXX-XXXX-XXXX-XXXX` (32 characters, 80 bits of entropy).

- Alphabet: `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (no `I`, `L`, `O`, `U`).
- Generation uses `secrets.token_bytes` with whole-byte consumption; there is no
  modulo reduction, so every character is uniformly distributed.
- Input is normalized before hashing: uppercase, separators removed. Ambiguous
  characters (`I`, `L`, `O`, `U`) are rejected rather than silently remapped.
- Only `HMAC-SHA-256(KEY_HASH_PEPPER, b"keysystem-key-v1\0" + normalized_key)`
  is stored. Plaintext keys are never written to the database or logs.

## 3. Device registration and authentication

### 3.1 Register

```
POST /api/device/register
Content-Type: application/json

{
  "hwid": "android-4f2c…",           // 16–128 chars from [A-Za-z0-9_-]
  "platform": "android" | "ios",
  "public_key": {                    // EC P-256 JWK (see §4)
    "kty": "EC", "crv": "P-256",
    "x": "base64url-unpadded-32-bytes",
    "y": "base64url-unpadded-32-bytes",
    "alg": "ES256", "use": "sig"
  },
  "app_id": "00000000-0000-0000-0000-000000000001",
  "client_version": "1.0.0"
}
```

Response `201 Created`:

```json
{
  "device_id": "8f14e45f-ea3b-4c1d-9a2e-…",
  "credential_id": "1c2d3e4f-…",
  "app_id": "00000000-0000-0000-0000-000000000001",
  "platform": "android",
  "status": "active"
}
```

Registration is idempotent for an identical `(app_id, hwid, public_key)`
combination. Re-registering the same HWID with a **different** public key is
treated as a reinstall: the credential is rotated and previously issued device
tokens are revoked. The HWID itself is hashed before storage; the raw value is
never persisted.

### 3.2 Challenge

```
POST /api/device/challenge
Content-Type: application/json

{ "hwid": "android-4f2c…", "app_id": "00000000-…" }
```

Response `200`:

```json
{
  "challenge_id": "9b0c…",
  "challenge": "base64url-unpadded-32-bytes",
  "expires_at": "2026-12-14T18:30:00Z",
  "credential_id": "1c2d3e4f-…",
  "signing_input": "KEYSYSTEM-CHALLENGE-V1\n<challenge>"
}
```

Challenges are single-use and expire after 300 seconds by default
(`CHALLENGE_TTL_SECONDS`; valid range 10–900). The raw challenge is returned exactly once; only its
SHA-256 digest is stored.

### 3.3 Verify challenge

```
POST /api/device/verify
Content-Type: application/json

{
  "hwid": "android-4f2c…",
  "challenge_id": "9b0c…",
  "challenge": "base64url-unpadded-32-bytes",
  "signature": "base64url-unpadded-64-bytes"
}
```

The signature is ECDSA P-256 over SHA-256 of the canonical string
`KEYSYSTEM-CHALLENGE-V1\n<challenge>`, encoded as raw `r || s` (IEEE P-1363,
64 bytes). The server rejects a challenge that does not match the stored digest
before attempting signature verification.

Response `200`:

```json
{
  "device_id": "8f14e45f-…",
  "credential_id": "1c2d3e4f-…",
  "token": "opaque-base64url",
  "token_type": "Bearer",
  "expires_at": "2026-12-15T18:30:00Z"
}
```

The token is opaque, stored only as an HMAC-SHA-256 digest, and expires after
12 hours by default (`DEVICE_TOKEN_TTL_SECONDS`; minimum 60 seconds).

### 3.4 Authenticated requests

Every request below carries:

```
Authorization: Bearer <token>
X-Key-System-Timestamp: <epoch milliseconds>
X-Key-System-Nonce: <base64url, 32 random bytes>
X-Key-System-Signature: <base64url, raw 64-byte P-1363 signature>
```

The signature covers the exact bytes sent:

```
KEYSYSTEM-REQUEST-V1
{METHOD}
{PATH}
{QUERY}
{SHA256(body) lowercase hex}
{TIMESTAMP_MS}
{NONCE}
```

`PATH` excludes the query string; `QUERY` is the raw query string in client order.
The server hashes the received body before parsing JSON, so whitespace and key
order are significant and must not be reformatted between signing and sending.

The timestamp must fall within `REQUEST_CLOCK_SKEW_SECONDS` (default 300) of the
server clock. The nonce is consumed atomically; replaying a nonce returns
`409 REPLAY_DETECTED`. Nonces are retained for `NONCE_TTL_SECONDS`, which must be
at least the clock skew.

## 4. Key lifecycle

### 4.1 Generate

```
POST /api/key/generate
{
  "activate": true,          // false creates a pending key
  "ttl_hours": 24,           // optional; clamped to MAX_KEY_TTL_HOURS
  "replace": true            // revoke the current active key first
}
```

Response `201 Created` — the only response that contains the plaintext key:

```json
{
  "key_id": "…",
  "status": "active",
  "key_prefix": "ABCD",
  "format": "4x4-crockford",
  "activated_at": "2026-12-14T18:30:00Z",
  "expires_at": "2026-12-15T18:30:00Z",
  "remaining_seconds": 86400,
  "revoked_at": null,
  "revoked_reason": null,
  "last_verified_at": null,
  "verify_count": 0,
  "key": "ABCD-EFGH-JKMN-PQRS"
}
```

If `activate` is `false`, the key is `pending`, `activated_at` and `expires_at`
are `null`, and it must be activated with §4.2 before it can be used. A device
may hold at most one active key and one pending key at a time.

### 4.2 Activate

```
POST /api/key/activate
{ "key": "ABCD-EFGH-JKMN-PQRS", "ttl_hours": 24 }
```

Activation sets `activated_at = now()` and `expires_at = activated_at + ttl`.
The 24-hour default comes from `KEY_TTL_HOURS`; the value is clamped to
`MAX_KEY_TTL_HOURS` and rejected with `TTL_CAP_REACHED` if the resulting absolute
lifetime would exceed `MAX_KEY_TOTAL_HOURS`.

### 4.3 Verify

```
POST /api/key/verify
{ "key": "ABCD-EFGH-JKMN-PQRS" }
```

```json
{
  "valid": true,
  "reason": null,
  "key_id": "…",
  "status": "active",
  "expires_at": "2026-12-15T18:30:00Z",
  "remaining_seconds": 86399,
  "key_prefix": "ABCD"
}
```

`valid` is `false` with one of `invalid`, `pending`, `revoked`, or `expired`.
A key that belongs to another device is deliberately reported as `invalid`:
the API never confirms that a guessed key exists elsewhere. Verification
increments `verify_count` and sets `last_verified_at` only on success.

### 4.4 Refresh

```
POST /api/key/refresh
{ "key_id": "…", "mode": "extend", "ttl_hours": 48 }
```

or

```
{ "key": "ABCD-…", "mode": "rotate", "ttl_hours": 24 }
```

`extend` moves `expires_at` to `now + ttl` (subject to the same caps).
`rotate` revokes the current key (recording `replaced_by_key_id`) and returns a
new active key in the `key` field. Supplying both `key_id` and `key` is rejected.

### 4.5 Revoke

```
POST /api/key/revoke
{ "key_id": "…", "reason": "user_request" }
```

or identify the key by value with `{ "key": "ABCD-…" }`. Revocation is final:
the row is retained for audit with `status = revoked` and a `revoked_at`
timestamp. A revoked key can never be verified again.

### 4.6 Status

```
GET /api/key/status?key_id=<uuid>
```

Returns the same shape as §4.1 without the plaintext key. Without `key_id`, the
device's active key is returned, falling back to a pending key.

## 5. Device information

```
GET /api/device/info
```

Returns `device_id`, `app_id`, `platform`, `status`, and `credential_id` for the
authenticated device.

## 6. Administrative API

Administrators authenticate separately from devices.

```
POST /api/admin/login
{ "username": "admin", "password": "…" }
```

```json
{
  "token": "opaque-base64url",
  "token_type": "Bearer",
  "expires_at": "2026-12-15T18:30:00Z"
}
```

Passwords are stored as Argon2id hashes. The returned token is stored only as an
HMAC digest and expires after 24 hours. `POST /api/admin/logout` revokes it.

All admin endpoints require `Authorization: Bearer <admin token>`:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/keys` | List keys (`app_id`, `device_id`, `status`, `limit`, `offset`) |
| `GET` | `/api/admin/keys/{key_id}` | Key detail |
| `POST` | `/api/admin/keys/{key_id}/revoke` | Revoke any key |
| `POST` | `/api/admin/keys/{key_id}/extend` | Extend `expires_at` |
| `POST` | `/api/admin/keys/{key_id}/rotate` | Replace with a new key |
| `GET` | `/api/admin/devices` | List devices |
| `GET` | `/api/admin/devices/{device_id}` | Device detail |
| `POST` | `/api/admin/devices/{device_id}/revoke` | Revoke device, credential, tokens, and all keys |
| `GET` | `/api/admin/audit` | Query audit events |
| `GET` | `/api/admin/stats` | Aggregate counts |

## 7. Public endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/healthz` | Liveness probe |
| `GET` | `/readyz` | Database readiness probe |
| `GET` | `/api/public/config` | Non-secret client configuration (key format, TTLs, demo flag) |
| `GET` | `/api/keys/public-key` | Ed25519 public key used to sign responses |
| `GET` | `/.well-known/keysystem/jwks` | JWKS form of the response-signing key |

## 8. Response signing

Successful JSON responses under `/api/key/*`, `/api/device/verify`, and
`/api/admin/*` carry:

```
X-Key-System-Signature: <base64url Ed25519 signature over the raw response body>
X-Key-System-Signature-Key-Id: <key id>
X-Key-System-Signature-Algorithm: Ed25519
X-Key-System-Response-Signed: true
```

Verification uses the Ed25519 public key published at
`/api/keys/public-key`. The signature protects the integrity of sensitive
payloads (key metadata, verification outcomes) against transport tampering; it
does not replace the TLS channel or the device request signature.

## 9. Errors

Errors use RFC 7807 problem documents:

```json
{
  "type": "https://keysystem.local/errors/key_not_active",
  "title": "Key is not active",
  "status": 409,
  "code": "KEY_NOT_ACTIVE",
  "detail": "Key has reached its maximum lifetime",
  "request_id": "…"
}
```

`request_id` correlates with structured access logs. Common codes:

| Code | HTTP | Meaning |
| --- | --- | --- |
| `INVALID_REQUEST` | 400 | Malformed JSON, unknown field, or failed validation |
| `INVALID_KEY` | 400 | Key is not in the configured format |
| `KEY_NOT_FOUND` | 404 | No key matches the identifier |
| `KEY_PENDING` | 409 | Key exists but has not been activated |
| `KEY_EXPIRED` | 409 | Server clock is past `expires_at` |
| `KEY_REVOKED` | 409 | Key was revoked |
| `KEY_NOT_ACTIVE` | 409 | Operation requires an active key |
| `ACTIVE_KEY_EXISTS` | 409 | Device already has an active key |
| `TTL_CAP_REACHED` | 409 | Requested lifetime exceeds policy |
| `DEVICE_REVOKED` | 403 | Device was revoked by an administrator |
| `DEVICE_CREDENTIAL_INVALID` | 401 | Credential was rotated or revoked |
| `INVALID_CHALLENGE` | 400 | Unknown, used, or expired challenge |
| `INVALID_SIGNATURE` | 400 | Malformed or invalid request/challenge signature |
| `REPLAY_DETECTED` | 409 | Nonce already used |
| `TOKEN_INVALID` | 401 | Bearer token missing, expired, or revoked |
| `UNAUTHORIZED` | 401 | Authentication required |
| `ADMIN_UNAUTHORIZED` | 401 | Invalid admin credentials or token |
| `FORBIDDEN` | 403 | Authenticated but not permitted |
| `RATE_LIMITED` | 429 | Too many requests in the window |
| `PAYLOAD_TOO_LARGE` | 413 | Body exceeds `MAX_REQUEST_BODY_BYTES` |
| `APP_NOT_FOUND` | 404 | Unknown `app_id` |
| `APP_DISABLED` | 403 | App is disabled |
| `INTERNAL_ERROR` | 500 | Unexpected server failure |
| `UNAVAILABLE` | 503 | Dependency unavailable |

## 10. Limits and operational behavior

- Rate limits are enforced transactionally in PostgreSQL with fixed windows:
  per-IP registration/challenge limits and per-device key operations.
- Request bodies are capped (`MAX_REQUEST_BODY_BYTES`, default 1 MiB).
- Access logs are structured JSON with a request ID; key material and raw HWIDs
  are never logged.
- Database queries run inside a per-request session that commits on success and
  rolls back on error.
- Expiry checks always use the server clock. A client that changes its system
  clock cannot extend a key; it only misreports the remaining time locally.
