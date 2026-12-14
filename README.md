# ZUME HWID Key System

Device-bound licensing for Android, iOS and WebView applications. ZUME binds a
generated licence key to a hardware identifier (HWID), gates key issuance behind
server-verified checkpoints, and exposes a REST API plus an admin dashboard for
operations.

> **Security posture.** HWID fingerprints are privacy-preserving identifiers,
> not absolute proof of hardware identity. Treat them as one signal and pair
> them with Android Play Integrity / Apple App Attest where available. ZUME
> never collects IMEI, serial numbers or other restricted hardware identifiers.

## Contents

- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [REST API](#rest-api)
- [Security model](#security-model)
- [Web clients](#web-clients)
- [Mobile SDKs](#mobile-sdks)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project layout](#project-layout)

## Architecture

```
Android / iOS / WebView
        │  HWID + device token
        ▼
Next.js App Router (public API + admin dashboard)
        │  Supabase client (service role, server-side only)
        ▼
PostgreSQL (Supabase) — applications, devices, keys, checkpoints, audit
```

- **Next.js 15 App Router** hosts the public API (`/api/*`), the admin
  dashboard (`/admin/*`) and the customer-facing flows (`/getkey`, `/key`,
  `/checkpoint/[sessionId]`).
- **Supabase** provides PostgreSQL, Row Level Security, and optional Edge
  Functions. The application talks to PostgreSQL directly through the Supabase
  JS client using a server-only service-role key; RLS remains enabled as a
  defence-in-depth layer.
- **Encryption at rest.** Key material is encrypted with AES-256-GCM using a
  dedicated `KEY_ENCRYPTION_KEY`. Plaintext key values only exist in request
  bodies and responses.
- **No client-side trust.** Expiry, revocation, checkpoint completion and
  device binding are always validated server-side. The `/key` page timer is a
  display convenience only.

## Quick start

### Prerequisites

- Node.js 22+
- npm 10+
- A Supabase project (free tier is sufficient)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
```

Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `KEY_ENCRYPTION_KEY` and `HWID_PEPPER`.
Generate the encryption key with `openssl rand -base64 32`.

### 3. Apply the database schema

Install the [Supabase CLI](https://supabase.com/docs/guides/cli/local-development),
link your project, then push the migration:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

See [docs/supabase-setup.md](docs/supabase-setup.md) for the full walkthrough,
including the local Docker workflow.

### 4. Seed a demo application

```bash
supabase db reset   # optional local seed
```

Or create an application through `/admin/apps` once an admin user exists.
Bootstrap the first administrator directly in SQL:

```sql
insert into admin_roles (user_id, role)
values ('00000000-0000-0000-0000-000000000000', 'owner');
```

### 5. Run the app

```bash
npm run dev
```

Open <http://localhost:3000/login>, sign in with your Supabase auth user, and
visit `/admin`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Public anon key used by the browser client. |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server-only key bypassing RLS. Never expose it. |
| `KEY_ENCRYPTION_KEY` | yes | 32-byte base64 key for AES-256-GCM key encryption. |
| `HWID_PEPPER` | yes | Secret mixed into HWID HMACs. |
| `CHECKPOINT_TOKEN_SECRET` | no | Overrides the default token-derivation secret. |
| `NEXT_PUBLIC_APP_ID` | no | Fallback application UUID for clients that omit `appId`. |
| `TRUSTED_PROXY_CIDRS` | no | Restricts which proxies may supply `x-forwarded-for`. |
| `WEBHOOK_TIMEOUT_MS` | no | Webhook delivery timeout (default `8000`). |
| `WEBHOOK_MAX_ATTEMPTS` | no | Webhook retry ceiling (default `5`). |

## REST API

All responses use `{ "error": { "code", "message", "details?", "requestId?" } }`
for failures and `{ "ok": true, ... }` for successes. UUIDs are required
wherever a resource identifier appears.

### Public endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness and database connectivity. |
| `POST` | `/api/device/register` | Register a device, return a one-time `deviceToken`. |
| `POST` | `/api/device/verify` | Validate a device credential. |
| `GET` | `/api/device/status` | Inspect a device binding. |
| `POST` | `/api/device/reset` | Revoke the bound key and issue a new token. |
| `POST` | `/api/key/status` | Return key state without revealing plaintext. |
| `POST` | `/api/key/activate` | Activate a pending key. |
| `POST` | `/api/key/refresh` | Extend an active key. |
| `POST` | `/api/key/revoke` | Revoke a key. |
| `POST` | `/api/key/verify` | Verify a key against its bound device. |
| `GET` | `/api/key/history` | Key lifecycle events for a device. |
| `POST` | `/api/checkpoint/create` | Start a checkpoint session. |
| `POST` | `/api/checkpoint/complete` | Complete all required checkpoints. |
| `POST` | `/api/checkpoint/status` | Poll checkpoint progress. |
| `POST` | `/api/checkpoint/verify` | Verify a completed session. |

### Admin endpoints

All admin routes require an authenticated admin session (Supabase Auth cookie)
and return `403` otherwise.

| Area | Paths |
| --- | --- |
| Keys | `GET /api/admin/keys`, `POST /api/admin/keys/create`, `.../revoke`, `.../extend`, `.../delete`, `.../export`, `GET /api/admin/keys/[keyId]/history` |
| Applications | `GET/POST /api/admin/apps`, `GET/DELETE/PATCH /api/admin/apps/[appId]` |
| Devices | `GET /api/admin/devices`, `POST /api/admin/devices/ban`, `.../unban`, `.../reset`, `GET /api/admin/devices/[deviceId]/history`, `POST /api/admin/devices/[deviceId]/revoke-key` |
| Checkpoints | `GET/POST /api/admin/checkpoints`, `PATCH/DELETE /api/admin/checkpoints/[checkpointId]`, `POST /api/admin/checkpoints/reorder`, `GET /api/admin/checkpoints/analytics` |
| Analytics | `GET /api/admin/statistics`, `GET /api/admin/analytics` |
| API clients | `GET /api/admin/api-clients`, `POST /api/admin/api-clients/create`, `PATCH/DELETE /api/admin/api-clients/[clientId]` |
| Webhooks | `GET /api/admin/webhooks`, `POST /api/admin/webhooks/create`, `PATCH/DELETE /api/admin/webhooks/[webhookId]`, `POST /api/admin/webhooks/[webhookId]/test` |
| Logs | `GET /api/admin/logs`, `GET /api/admin/action-logs`, `GET /api/admin/api-usage` |

The full request/response contract, including pagination and error codes, is
documented in [docs/api-reference.md](docs/api-reference.md).

## Security model

1. **Identity.** Administrators sign in through Supabase Auth. The session cookie
   is verified by `src/middleware.ts` before any `/admin/*` route renders.
2. **Device identity.** A device is registered with a client-generated UUID and
   a HWID. The HWID is stored as `hmac_sha256(pepper, hwid)`; the raw value is
   never persisted. Registration returns a random `deviceToken` once; only its
   SHA-256 hash is stored.
3. **Key binding.** A key row is bound to exactly one device. A key can only be
   activated or verified while that binding is valid. Resetting the device
   revokes the key and clears the binding.
4. **Key protection.** Key material never appears in logs. At rest it is
   AES-256-GCM encrypted; plaintext is returned only to the owning device.
5. **Expiration.** `expires_at` is authoritative. Activation sets a default TTL
   of 24 hours (configurable per application); refresh extends within policy.
6. **Checkpoints.** Ordered checkpoints are stored per application. Completion
   is verified server-side against the session's `metadata.checkpoint_ids`; a
   one-time completion token is hashed and stored per checkpoint.
7. **Rate limiting.** Sliding-window limits are applied per IP and per device
   token. Public endpoints return `429` with `Retry-After`.
8. **Audit.** Every successful and failed authentication, activation, revocation
   and admin action writes an audit row. Internal errors are never exposed with
   stack traces.

## Web clients

- `/getkey` — start a licence request; shows application branding and progress.
- `/checkpoint/[sessionId]` — ordered verification steps with server-driven
  state.
- `/key` — displays the licence, copy button, expiry countdown, refresh and
  revoke controls.
- `/demo/android` and `/demo/ios` — HTML demos of the mobile SDK flow. They use
  the real API and never simulate success.

## Mobile SDKs

- **Android** — `sdks/android` (Kotlin, Gradle). See
  [sdks/android/README.md](sdks/android/README.md).
- **iOS** — `sdks/ios` (Swift Package Manager). See
  [sdks/ios/README.md](sdks/ios/README.md).

Both SDKs expose the same surface: register a device, run checkpoints, obtain
the key, refresh, verify and revoke.

## Testing

```bash
npm run typecheck
npm test                 # unit + integration
npm run test:unit
npm run test:integration
```

Unit tests cover crypto, HWID hashing, validation, key policy and rate limiting.
Integration tests exercise route handlers with a mocked Supabase client. See
[docs/testing.md](docs/testing.md).

## Deployment

The application is a standard Next.js production build and deploys unchanged to
Vercel:

```bash
npm run build
npm start
```

Environment variables must be configured in the hosting provider's dashboard.
Database migrations are applied separately with `supabase db push`. See
[docs/deployment.md](docs/deployment.md) and
[docs/vercel-deployment.md](docs/vercel-deployment.md).

## Project layout

```
src/app/            App Router pages and API route handlers
src/components/     UI primitives, layout and admin screens
src/lib/            Crypto, HWID, validation, services and Supabase clients
supabase/migrations Database schema and migrations
sdks/               Android and iOS SDKs
tests/              Unit and integration tests
docs/               API, security and deployment documentation
```
