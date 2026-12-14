# Build and Deployment Guide

This guide covers building and operating the reference backend, its database
migrations, and the client SDKs. It assumes Linux with PostgreSQL 14+ and a
TLS-terminating reverse proxy (nginx, Caddy, or an ingress controller).

## 1. Components

| Component | Path | Purpose |
| --- | --- | --- |
| Backend | `src/keysystem/` | FastAPI application (`create_app()`) |
| Database | `migrations/` | Alembic schema and seed data |
| Android SDK | `android/` | Kotlin library + sample app |
| iOS SDK | `ios/` | Swift package + XCFramework build script |
| Browser demo | `demo/` | Self-contained `getKey` flow preview |

## 2. Database

The application requires PostgreSQL 14 or newer. The schema uses partial unique
indexes, PostgreSQL enum types, and `gen_random_uuid()` (available in the core
server since PostgreSQL 13; no extension is required).

Create the database and a least-privilege role:

```bash
createdb keysystem
psql -d keysystem -c "CREATE ROLE keysystem_app LOGIN PASSWORD '<secret>';"
psql -d keysystem -c "GRANT ALL ON SCHEMA public TO keysystem_app;"
```

Apply migrations:

```bash
export DATABASE_URL='postgresql+psycopg://keysystem_app:<secret>@db.internal:5432/keysystem'
alembic upgrade head
```

`migrations/env.py` commits DDL after `context.run_migrations()`; do not remove
that commit, otherwise the migration transaction is rolled back when the
connection closes.

### Schema invariants

- One `active` credential per device (`revoked_at IS NULL`).
- At most one `active` key and at most one `pending` key per device, enforced by
  partial unique indexes whose predicates include the status literal.
- Unique key hashes; no plaintext keys are stored.
- Unique `(device_id, nonce)` for replay protection.
- Unique `(app_id, hwid_hash)` per device.

### Backups

Use `pg_dump -Fc` for logical backups and test restores regularly. Backups
contain key hashes and Argon2id password hashes; treat them as sensitive. Do
not copy production databases into test environments.

## 3. Backend configuration

Configuration is loaded from environment variables (see `.env.example`) and
validated at startup. Production mode (`ENVIRONMENT=production`) requires:

- `ENFORCE_HTTPS=true`
- `RESPONSE_SIGNING_PRIVATE_KEY_PEM` or `RESPONSE_SIGNING_PRIVATE_KEY_FILE`
- `KEY_HASH_PEPPER` of at least 32 characters
- `DATABASE_URL`

Generate the signing key once and store it in a secret manager:

```bash
openssl genpkey -algorithm ED25519 -out signing-key.pem
openssl pkey -in signing-key.pem -pubout -out signing-public.pem
```

The Ed25519 key signs sensitive responses; it is independent of the device
P-256 keys. Rotate it by publishing a new key id and keeping the previous public
key available until clients refresh.

## 4. Running the API

### Development

```bash
python -m venv .venv && .venv/bin/pip install -e ".[dev]"
cp .env.example .env       # edit values
.venv/bin/keysystem serve --reload
```

### Production

Use a WSGI/ASGI server with multiple workers. The application object is
`keysystem.api.app:app`; `create_app()` builds a fresh instance with explicit
settings and is preferred in tests.

```bash
export ENVIRONMENT=production
export ENFORCE_HTTPS=true
export DATABASE_URL='postgresql+psycopg://keysystem_app:<secret>@db.internal:5432/keysystem'
export KEY_HASH_PEPPER="$(openssl rand -base64 48)"
export RESPONSE_SIGNING_PRIVATE_KEY_FILE=/etc/keysystem/signing-key.pem
export KEY_SIGNING_KEY_ID=2026-12-key-1

gunicorn keysystem.api.app:app \
  --worker-class uvicorn.workers.UvicornWorker \
  --workers 4 \
  --bind 0.0.0.0:8000 \
  --timeout 60
```

Terminate TLS at the proxy and forward `X-Forwarded-Proto`; the application
enforces HTTPS when `ENFORCE_HTTPS=true` and emits HSTS headers. Never expose the
raw ASGI port to the public internet.

### Health checks

- `/healthz` — process is alive.
- `/readyz` — database reachable and migrations applied.

Configure liveness on `/healthz` and readiness on `/readyz`; do not restart
pods for a transient database outage.

## 5. Client SDK build

### Android

The library is an Android library module (`android/keysystem`) plus a sample
application (`android/sample`). Build and test with Gradle:

```bash
cd android
gradle :keysystem:assembleRelease :keysystem:test
```

The CI workflow uses the Gradle CLI directly; if you prefer a checked-in wrapper,
run `gradle wrapper --gradle-version 8.7` once.

Publish `keysystem/build/outputs/aar` to your artifact repository, or consume
the module through a composite build. The sample app demonstrates
initialization, generation, and verification.

### iOS

Swift Package Manager is the primary distribution path; no generated project is
required. To produce an XCFramework for binary distribution:

```bash
cd ios
xcodegen generate --spec project.yml   # optional, for XCFramework packaging
./scripts/build-xcframework.sh build/xcframework
```

`Package.swift` declares the module graph (`KeySystem` → `KeySystemNetwork` →
`KeySystemStorage`/`KeySystemCrypto`). Tests run with `swift test`.

## 6. Security hardening checklist

- Serve only over TLS 1.2+; disable compression and HTTP/2 downgrade paths.
- Keep `KEY_HASH_PEPPER` and `RESPONSE_SIGNING_PRIVATE_KEY` out of images and
  logs; inject them at runtime from a secret manager.
- Restrict database access to the application role; revoke public schema
  create privileges.
- Enable PostgreSQL audit logging and connection encryption where policy
  requires it.
- Alert on spikes in `401`/`403`, `REPLAY_DETECTED`, and `RATE_LIMITED`.
- Rotate device credentials by revoking devices; rotate the response signing
  key on a published schedule.
- Run `ruff`, `mypy`, and the test suites in CI (see `pyproject.toml`).

## 7. Vercel and Supabase

Two common deployment split:

- **Frontend/demo on Vercel.** `demo/` is a static site with no build step.
  Import the repository into a Vercel project with root directory `demo` (or
  deploy `demo/vercel.json`); the demo runs entirely in the browser and never
  calls the API.
- **Database on Supabase.** Create a dedicated Supabase project, apply
  `migrations/supabase/0001_initial.sql`, and point `DATABASE_URL` at the
  Session pooler. See `docs/SUPABASE.md` for the full connection format.

The FastAPI application itself is a stateful ASGI service with background
workers; run it on a container/VM host (or a platform with an ASGI runtime)
and put TLS in front of it. Vercel's serverless functions are not a drop-in
replacement for the worker model, and the demo deliberately does not embed API
credentials in the browser.

## 8. Upgrades

1. Take a verified backup.
2. Deploy the new application image without running migrations yet.
3. Run `alembic upgrade head` as a dedicated step.
4. Restart workers; verify `/readyz`.
5. Monitor error rates and key verification latency.

Downgrades are not guaranteed: revoked keys and audit rows are append-only.
