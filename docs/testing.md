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
  helpers.ts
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

- success paths (registration, checkpoint creation, activation);
- authentication failures (`401`, `403`) and audit-log writes;
- state conflicts (`409`) such as HWID changes and device limits;
- rate-limit responses (`429` with `Retry-After`);
- admin authorization (`401`/`403`).

The helper in `tests/integration/helpers.ts` builds a `NextRequest`, stubs the
Supabase client, and captures the response plus inserted audit rows. A test then
asserts on the status code and the returned envelope.

## CI

Typecheck and tests run on every pull request. The production build is run
after tests pass:

```bash
npm run typecheck && npm test && npm run build
```
