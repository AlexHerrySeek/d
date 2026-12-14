# KeySystem iOS Library

Swift package (iOS 15+) implementing the Native HWID Key Authentication client.
The library never generates keys locally: the server generates keys, binds them
1:1 to a HWID, and remains the sole authority on validity.

## Distribution

Two supported paths:

1. **Swift Package Manager (recommended).** Add the repository URL in Xcode, or
   depend on it from `Package.swift`. `Package.swift` exposes the `KeySystem`
   product plus its `KeySystemCrypto`, `KeySystemStorage`, and `KeySystemNetwork`
   targets for tests and advanced integrations.
2. **XCFramework.** Run `./scripts/build-xcframework.sh` (requires Xcode and,
   optionally, XcodeGen) and drag `KeySystem.xcframework` into an app target.

## Integration

```swift
import KeySystem

let keySystem = try KeySystem.initialize(baseUrl: "https://api.example.com")
let hwid = try await keySystem.getHWID()
let generated = try await keySystem.generateKey()
let outcome = try await keySystem.verifyKey(generated.key)
let valid = try await keySystem.isKeyValid(generated.key)
let refreshed = try await keySystem.refreshKey(keyId: generated.keyId, mode: .extend, ttlHours: 24)
try await keySystem.revokeKey(keyId: generated.keyId, reason: "user_request")
```

All methods are `async`; network work runs on `URLSession`'s executor.

## What is protected where

| Concern | Implementation |
| --- | --- |
| Key generation | Server-side CSPRNG; the client never invents keys |
| Device signing key | Keychain (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`), EC P-256, non-exportable |
| Device identifier | `UIDevice.identifierForVendor`, persisted in the Keychain; no serial number, IMEI, MAC, or other restricted identifier |
| Request integrity | ECDSA P-256 over SHA-256 with CryptoKit `.iecP1363` (raw `r || s`) |
| Token storage | In-memory only; re-obtained through a challenge on cold start |
| Expiry | Server-side; the client never decides validity |

## Reinstall and identity changes

`identifierForVendor` changes when the app is uninstalled and reinstalled, so a
reinstalled app registers as a new device. Within an installation the identifier
is stable across launches. A restored device backup does not transfer the
Keychain item, which is the intended privacy behavior.

## Testing

```bash
swift test
```

`KeyCodecTests` covers the Crockford-Base32 codec, pepper-bound hashing, and the
SHA-256 hex helper. `CanonicalTests` pins the canonical request format that the
server verifies byte for byte.
