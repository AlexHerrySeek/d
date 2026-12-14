# ZUME Android SDK

Kotlin client for the ZUME HWID key system. The SDK uses only the Android SDK
and the JDK HTTP client — no third-party networking or JSON dependency is
required.

## Installation

Add the local module to your app:

```kotlin
// settings.gradle.kts
include(":zume-sdk")
```

```kotlin
// app/build.gradle.kts
dependencies {
    implementation(project(":zume-sdk"))
}
```

For published builds, replace the module dependency with the Maven artifact
once it is released.

## Usage

```kotlin
val zume = ZumeClient(
    baseUrl = "https://api.example.com",
    appId = "00000000-0000-0000-0000-000000000000",
    platform = ZumePlatform.ANDROID,
    tokenStore = EncryptedTokenStore(context),
)

val deviceId = ZumeDeviceId.new()
val hwid = ZumeHardwareId.stableHwid(context)

val registration = zume.register(deviceId, hwid)
// Persist deviceId alongside the token. Registration is idempotent.

val session = zume.createCheckpointSession(deviceId)
for (step in session.steps) {
    // step.id, step.position, step.name, step.required, step.type
    // Run the application-specific verification for this step.
    // The server decides whether the step is complete; the client only
    // reports progress through the application UI.
}

val key = zume.completeCheckpoints(session.sessionId, deviceId)
```

`completeCheckpoints` returns the plaintext key once. The completion endpoint
confirms the checkpoint and key status; the SDK then reads the active key from
`/api/key/status` (which only returns plaintext while the key is active) and
throws `ZumeException` with code `MISSING_KEY` if none is returned. Store the
key in the platform secure storage and never log it.

## Operations

| Method | Purpose |
| --- | --- |
| `register` | Register or re-verify a device. |
| `createCheckpointSession` | Start a checkpoint session. |
| `completeCheckpoints` | Complete all required steps and activate the key. |
| `getKeyStatus` | Read status, expiry and masked hint; `key` carries the plaintext while active. |
| `activateKey` | Activate a key that was delivered out of band. |
| `refreshKey` | Extend an active key (requires the current key). |
| `revokeKey` | Revoke the key. |
| `verifyKey` | Confirm that a key belongs to this device and is active. |
| `getHistory` | Read recent lifecycle events. |
| `resetDevice` | Revoke the bound key and rotate the device token. |
| `logout` | Clear the in-memory token. |

## Build and test

Requires JDK 17 and an Android SDK with `compileSdk 35` installed. From
`sdks/android`:

```bash
gradle test build
```

The same commands run in `.github/workflows/sdk-build.yml` whenever files under
`sdks/**` change.

## HWID guidance

`ZumeHardwareId.stableHwid` uses `Settings.Secure.ANDROID_ID`, which is scoped
to the app signing key and device, and is not a serial number. On devices where
it is unavailable, the SDK persists a random value in the app's private storage.
IMEI, serial numbers and other restricted identifiers are never read.

HWID values are an abuse signal, not a hardware root of trust. For high-value
licences, combine them with Play Integrity server-side verification.

## Token storage

`InMemoryTokenStore` keeps the token in memory only. Production apps should
implement `TokenStore` with `EncryptedSharedPreferences` or an equivalent
keystore-backed store.
