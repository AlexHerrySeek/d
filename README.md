# Native HWID Key Authentication

A complete, production-oriented HWID key authentication system: a Python
(FastAPI) reference API, a PostgreSQL schema with migrations, native Android and
iOS SDKs, an administrative API, and a browser demo of the key-generation flow.

The design goal is narrow and strict: **the server is the sole authority on
whether a key is valid**. Clients hold a non-exportable signing key, request
short-lived tokens through a challenge/response handshake, and sign every
request. Keys are generated server-side with a CSPRNG, bound 1:1 to a stable
device fingerprint, expire on a server-side clock, and can be revoked at any
time.

## Highlights

- **HWID without restricted identifiers.** Android uses `Settings.Secure.ANDROID_ID`
  (SSAID); iOS uses `UIDevice.identifierForVendor`. Neither IMEI, serial number,
  MAC address, nor other platform-restricted hardware identifiers are used.
- **Secure key generation.** Crockford-Base32, four groups of four characters by
  default (`XXXX-XXXX-XXXX-XXXX`), 80 bits of entropy, unbiased whole-byte
  consumption. Only an HMAC-SHA-256 digest is stored.
- **Challenge/response authentication.** ECDSA P-256 keys live in Android
  Keystore / iOS Keychain and never leave the device. Challenges are single-use
  and stored only as digests.
- **Signed, replay-resistant requests.** Every authenticated request carries a
  fresh nonce and a signature over a canonical string that binds method, path,
  query, body hash, timestamp, and nonce.
- **Server-side expiry.** Validity is computed from the database clock; a client
  that changes its system clock cannot extend a key.
- **Response signing.** Sensitive responses are signed with Ed25519 so clients
  can detect tampering independently of the transport.
- **No secrets in clients.** There is no API secret, private key, or signing key
  in the Android or iOS packages.

## Architecture

```
┌──────────────┐   challenge + signature    ┌──────────────────────────┐
│ Android / iOS│ ──────────────────────────► │  FastAPI reference API   │
│  SDK client  │ ◄─────────────────────────  │  services · security     │
│              │   signed JSON + Ed25519     │  middleware · audit      │
│  Keystore /  │                             └────────────┬─────────────┘
│  Keychain    │                                          │
└──────────────┘                                   ┌────────▼─────────────┐
                                                   │  PostgreSQL          │
                                                   │  keys · devices ·    │
                                                   │  nonces · audit      │
                                                   └──────────────────────┘
```

Request flow for a key operation:

1. `POST /api/device/challenge` returns a single-use challenge.
2. The client signs `KEYSYSTEM-CHALLENGE-V1\n<challenge>` with its Keystore /
   Keychain key.
3. `POST /api/device/verify` exchanges the signature for a bearer token.
4. Key operations are sent with a per-request signature and fresh nonce.
5. The server hashes the key, checks device binding and server-side expiry,
   updates counters, and returns the outcome.

## Repository layout

```
src/keysystem/          FastAPI application (api, services, security, crypto, db)
migrations/             Alembic schema and initial migration
tests/                  unit + integration suites (PostgreSQL via pgserver)
.github/workflows/      CI for backend, Android library, and iOS library
docs/                   API reference, deployment, and Supabase guide
demo/                   browser demo of the getKey flow (no backend required)
android/                Kotlin Android library + sample app
ios/                    Swift package, tests, XCFramework build script
pyproject.toml          package metadata, tooling configuration
.env.example            documented environment variables
```

## Quickstart

```bash
python -m venv .venv
.venv/bin/pip install -e ".[dev]"
cp .env.example .env
.venv/bin/alembic upgrade head
.venv/bin/keysystem serve --reload
```

The API listens on `http://127.0.0.1:8000` by default for local development.
Production configuration (HTTPS enforcement, signing key, pepper) is validated
at startup; see `docs/DEPLOYMENT.md`.

### Run the tests

```bash
.venv/bin/pytest -q
```

The integration suites create (or reuse) a disposable PostgreSQL instance and
apply the real Alembic migration before running. Unit tests cover the codec,
canonical strings, and signature conversion. At the time of writing the suite is
green: 31 tests passing.

## API summary

| Area | Endpoints |
| --- | --- |
| Device | `POST /api/device/register`, `/challenge`, `/verify`; `GET /api/device/info` |
| Key | `POST /api/key/generate`, `/activate`, `/verify`, `/refresh`, `/revoke`; `GET /api/key/status` |
| Admin | `POST /api/admin/login`, `/logout`; key and device management; audit and stats |
| Public | `/healthz`, `/readyz`, `/api/public/config`, `/api/keys/public-key`, `/.well-known/keysystem/jwks` |

See [docs/API.md](docs/API.md) for request and response schemas, canonical
signing strings, error codes, and response-signature headers.

## CI and release artifacts

GitHub Actions workflows build and verify both native SDKs:

- `android.yml` runs unit tests and produces `keysystem-release.aar`.
- `ios.yml` runs `swift test` and builds `KeySystem.xcframework` (requires XcodeGen on the macOS runner).
- `backend.yml` runs lint and the PostgreSQL-backed test suite.

Artifacts are uploaded per workflow run; attach them to GitHub releases for
distribution. The workflows do not publish to Maven Central or the App Store;
that remains a release-owner step.

> **Status as of 2026-12-14:** the workflows are committed and pushed to
> `arena/724065a3-d`. The repository's GitHub account is currently locked for a
> billing issue, so every run is rejected before any job starts with the
> annotation *"The job was not started because your account is locked due to a
> billing issue."*

**Android verification performed locally.** The sandbox has no JDK, Gradle, or
Android SDK, but it does have a JVM, so the library was compiled with
Kotlin 2.5.0 against a stub surface for the Android, OkHttp, and
kotlinx-serialization APIs (73 classes produced, no errors), and the two
unit-test classes were then executed on the JVM: **10/10 passed**. That run
caught defects that review alone missed — a missing `GenerateKeyOptions`
import, missing `KeySystemException` / `RequestSigner` / `ECGenParameterSpec`
imports, a `DeviceIdentity()` call on an `object`, enum JSON names that did
not match the API's lowercase values, a DER parser that skipped the outer
`SEQUENCE` tag, and a test fixture that expected the valid character `A` to be
rejected. The Kotlin codec was also spot-checked against the Python backend
for identical `normalize_key`, HMAC-SHA-256 `key_hash`, SHA-256 hex digests,
canonical request strings, and canonical challenge strings.

This is a strong type-check and test pass, but it is not a substitute for the
real Gradle build in `android.yml` (Android framework APIs and dependency
versions are stubbed), and the iOS SDK still has no compiler available here.

## Native SDKs

### Android (Kotlin, API 24+)

```kotlin
val keySystem = KeySystem.initialize(
    context = applicationContext,
    config = KeySystem.Config(baseUrl = "https://api.example.com"),
)
val hwid = keySystem.getHWID()
val generated = keySystem.generateKey()          // plaintext key, returned once
val outcome = keySystem.verifyKey(generated.key) // server-side decision
```

The library stores its P-256 signing key in Android Keystore, exposes
`generateKey`, `activateKey`, `verifyKey`, `isKeyValid`, `getStatus`,
`refreshKey`, and `revokeKey`, and ships consumer ProGuard rules. See
`android/keysystem/README.md` for integration details.

### iOS (Swift, iOS 15+)

```swift
import KeySystem

let keySystem = try KeySystem.initialize(baseUrl: "https://api.example.com")
let generated = try await keySystem.generateKey()
let outcome = try await keySystem.verifyKey(generated.key)
```

The package is Swift Package Manager compatible; an XCFramework can be built
with `ios/scripts/build-xcframework.sh`. See `ios/README.md`.

### Reinstall behavior

A reinstall produces a new vendor/platform identifier and therefore a new device
record. This is intentional: silently reusing an identity after uninstall would
let a new installation inherit the previous device's keys. In-app reinstall
flows that must preserve identity should pair the HWID with an account-level
credential instead.

## Browser demo

`demo/` is a self-contained HTML/JavaScript preview of the `getKey` flow. It
uses WebCrypto P-256 keys and IndexedDB, and an in-memory replica of the server's
key rules (single active key, TTL, revocation, replay detection, server-side
expiry). It is explicitly not a credential store and does not contact the
reference server.

```bash
cd demo && python3 -m http.server 8080
# open http://127.0.0.1:8080
```

The demo includes an “advance server clock” control that demonstrates why expiry
must be enforced server-side: a one-hour key becomes invalid the moment the
server clock passes its expiry, regardless of the device clock.

## Security model

| Threat | Mitigation |
| --- | --- |
| Key theft from database | Keys stored only as HMAC-SHA-256 digests with a secret pepper |
| Device impersonation | Non-exportable P-256 key in Keystore/Keychain; challenge signature |
| Request tampering | Signature over exact body bytes; canonical string includes path/query |
| Replay | Atomic nonce consumption with `UNIQUE(device_id, nonce)` |
| Clock tampering | Server-side expiry; client clock never decides validity |
| Brute force | Rate limits per IP and per device; Argon2id for admin passwords |
| Credential theft from disk | Tokens kept in memory; no plaintext keys persisted |
| Response tampering | Ed25519 signatures on sensitive responses |

Known limitations are documented rather than hidden: response signatures protect
integrity but not freshness (they are not countersigned), and the browser demo is
a behavioural preview, not a production credential store.

## Documentation

- [API reference](docs/API.md)
- [Deployment guide](docs/DEPLOYMENT.md)
- [Supabase schema and connection](docs/SUPABASE.md)
- [Android SDK](android/keysystem/README.md)
- [iOS SDK](ios/README.md)
- [Demo](demo/index.html)
