# ZUME iOS SDK

Swift Package Manager client for the ZUME HWID key system. Requires iOS 15+ and
Swift 5.9+.

## Installation

In Xcode: **File → Add Package Dependencies** and point to the repository URL,
then select the `ZumeSDK` library product.

For local development, add the package by path:

```text
sdks/ios
```

## Usage

```swift
import ZumeSDK

let zume = ZumeClient(
    baseURL: URL(string: "https://api.example.com")!,
    appId: "00000000-0000-0000-0000-000000000000"
)

let deviceId = ZumeDeviceId.new()
let hwid = ZumeHardwareId.stableHwid()
let registration = try await zume.register(deviceId: deviceId, hwid: hwid)

let session = try await zume.createCheckpointSession(deviceId: deviceId)
for step in session.steps {
    // step.id, step.position, step.name, step.required, step.type
    // Present the application-specific verification UI for this step.
    // Completion is decided by the server; the client never self-certifies.
}

let key = try await zume.completeCheckpoints(sessionId: session.sessionId, deviceId: deviceId)
// Store `key.key` in the Keychain. Never log it.
```

`completeCheckpoints` returns the plaintext key once. The completion endpoint
confirms the checkpoint; the SDK then reads the active key from `/api/key/status`
(plaintext is returned only while the key is active) and throws `ZumeError` with
code `MISSING_KEY` when nothing is available.
```

`createCheckpointSession` throws `KeyAlreadyIssued` when the device already has
a valid key; the associated key metadata is available on the error.

## Operations

| Method | Purpose |
| --- | --- |
| `register` | Register or re-verify a device. |
| `createCheckpointSession` | Start a checkpoint session. |
| `completeCheckpoints` | Complete all required steps and activate the key. |
| `keyStatus` | Read status, expiry and hint; `key` carries the plaintext while active. |
| `activateKey` | Activate a key delivered out of band. |
| `refreshKey` | Extend an active key (requires the current key). |
| `revokeKey` | Revoke the key. |
| `verifyKey` | Confirm that a key belongs to this device and is active. |
| `keyHistory` | Read recent lifecycle events. |
| `resetDevice` | Revoke the bound key and rotate the device token. |
| `logout` | Clear the token store. |

## Build and test

Requires Xcode 15.3 or newer (Swift 5.9 toolchain). From `sdks/ios`:

```bash
swift test
swift build -c release
```

The same tests run in `.github/workflows/sdk-build.yml` on macOS runners.

## HWID guidance

`ZumeHardwareId.stableHwid` uses `UIDevice.identifierForVendor`. It is not an
IMEI or serial number. On simulator or restricted builds it may be unavailable;
the SDK returns `ios:unavailable` rather than inventing a hardware claim. For
high-value licences, combine the fingerprint with App Attest verification on
your server.

## Token storage

`InMemoryTokenStore` keeps the token in memory. Production apps should implement
`TokenStoring` with the Keychain.
