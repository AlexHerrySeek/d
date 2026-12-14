# KeySystem Android Library

Kotlin Android library (API 24+) that implements the Native HWID Key
Authentication client. The library performs no key generation locally: the
server generates keys, binds them to a HWID, and is the sole authority on
validity.

## Target and portability

The Android SDK targets the Kotlin/JVM runtime because the Android Keystore is
exposed through the Android framework, not through a cross-platform crypto
API. The codec and canonical-signing core (`KeyCodec`, `RequestSigner`) is pure
Kotlin with no Android dependencies, so it can be reused from a Kotlin
Multiplatform module if a shared implementation is later needed. Device-bound
storage and identity remain platform-specific by design.

## Integration

1. Add the module to your app (recommended: publish to Maven Central or a private
   repository, or include it as a composite build).
2. Add the dependency:

   ```kotlin
   dependencies { implementation("com.example:keysystem:1.0.0") }
   ```

3. Initialize once, before any key call:

   ```kotlin
   val keySystem = KeySystem.initialize(
       context = applicationContext,
       config = KeySystem.Config(baseUrl = "https://api.example.com"),
   )
   ```

4. Use the API:

   ```kotlin
   val hwid = keySystem.getHWID()                    // stable, non-restricted
   val generated = keySystem.generateKey()           // plaintext key, shown once
   val activated = keySystem.activateKey(generated.key)
   val outcome = keySystem.verifyKey(generated.key)  // server decides validity
   val valid = keySystem.isKeyValid(generated.key)
   keySystem.refreshKey(keyId = generated.keyId, options = RefreshOptions(mode = RefreshMode.EXTEND, ttlHours = 24))
   keySystem.revokeKey(keyId = generated.keyId, RevokeOptions(reason = "user_request"))
   ```

`generateKey`, `activateKey`, `verifyKey`, `getStatus`, `refreshKey` and
`revokeKey` are `suspend` functions. They block only on `Dispatchers.IO`.

## What is protected where

| Concern | Implementation |
| --- | --- |
| Key generation | Server-side `secrets.token_bytes` (Python) or equivalent CSPRNG; the client never invents keys |
| Device signing key | Android Keystore, EC P-256, non-exportable, `PURPOSE_SIGN` |
| Device identifier | `Settings.Secure.ANDROID_ID` (SSAID), persisted; no IMEI, serial number, MAC, or other restricted identifier |
| Request integrity | ECDSA P-256 over SHA-256, canonical string, fresh 32-byte nonce per request |
| Token storage | In-memory only; re-obtained through a challenge on cold start |
| Expiry | Server-side; the client never decides validity |

## Reinstall and identity changes

`ANDROID_ID` is reset on uninstall/factory reset, so a reinstalled app presents a
new HWID and registers as a new device. Within one installation the identifier
is stable across process restarts. If a user restores app data on a new
installation, the server treats the new HWID as a separate device; the previous
key remains bound to the old device until the user revokes it.

## ProGuard / R8

The library ships consumer rules that keep the public API and the Keystore
alias. No reflection is used, so no additional keep rules are required.

## Testing

```bash
gradle :keysystem:test
```

If you prefer the wrapper, generate it once with `gradle wrapper --gradle-version 8.7`
and use `./gradlew` thereafter.

`KeyCodecTest` covers the Crockford-Base32 codec and pepper-bound hashing.
`RequestSignerTest` covers canonical strings and DER-to-P-1363 conversion.
Instrumented tests for the Keystore path run on a device or emulator.
