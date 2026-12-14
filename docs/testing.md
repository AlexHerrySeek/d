# Testing

## Commands

```bash
npm run typecheck          # TypeScript strict check
npm test                   # all tests, once
npm run test:unit          # unit tests only
npm run test:integration   # integration tests only
npm run test:watch         # watch mode
```

## Layout

```
tests/unit/
  crypto.test.ts
  hwid.test.ts
  validation.test.ts
  key-policy.test.ts
  rate-limit.test.ts

tests/integration/
  api.test.ts
  services.test.ts
```

## Unit tests

Unit tests import pure modules and assert deterministic behaviour:

- `crypto.test.ts` — AES-256-GCM round trips, tamper detection, envelope
  format, key generation alphabet/length, UUID detection.
- `hwid.test.ts` — HMAC stability, pepper sensitivity, platform labels,
  token hashing.
- `validation.test.ts` — zod schemas accept valid payloads and reject malformed
  ones (invalid UUIDs, oversized HWIDs, bad enums).
- `key-policy.test.ts` — expiry windows, refresh eligibility, checkpoint
  requirements.
- `rate-limit.test.ts` — sliding-window eviction and reset behaviour.

## Integration tests

Integration tests exercise route handlers with a mocked Supabase client. They
verify:

- success paths (registration returns a device token and sets the `zume_device`
  cookie; health reports the service version);
- configuration failures (`503 CONFIG_ERROR` when the app id is missing);
- rate-limit responses (`429` with `Retry-After` after the first allowed burst);
- authentication failures (`401` for an unknown key, `403` when a key is bound to
  a different device) and the audit-log writes that accompany them;
- checkpoint behaviour (`alreadyHasKey` when a key is already active, and the
  `deviceId` validation on `GET /api/key/history`).

`services.test.ts` covers the bounded lookups used by the application resolver
and the key lookup: an empty selection resolves to `null`, the most recent key
wins, and a missing application raises `NOT_FOUND` instead of leaking an empty
result.

Route tests build the request with `NextRequest` and stub the service modules
(`@/lib/services/*`, `@/lib/auth/device`, `@/lib/config`); the service tests stub
`@/lib/supabase/admin` with a chainable in-memory client. Both styles assert on
the HTTP status and the `{ error: { code } }` envelope.

## CI

Typecheck and tests run on every pull request. The production build is run
after tests pass:

```bash
npm run typecheck && npm test && npm run build
```
