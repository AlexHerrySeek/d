package com.keysystem

import android.content.Context
import com.keysystem.api.ApiClient
import com.keysystem.model.ActivateKeyOptions
import com.keysystem.model.GenerateKeyOptions
import com.keysystem.model.GeneratedKey
import com.keysystem.model.KeyStatus
import com.keysystem.model.RefreshOptions
import com.keysystem.model.RefreshResult
import com.keysystem.model.RevokeOptions
import com.keysystem.model.VerificationResult
import com.keysystem.network.OkHttpTransport
import com.keysystem.storage.AndroidKeystoreKeyStore
import com.keysystem.storage.DeviceIdentity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Public entry point for the Android SDK.
 *
 * ```kotlin
 * val keySystem = KeySystem.initialize(context, KeySystemConfig(baseUrl = "https://api.example.com"))
 * val hwid = keySystem.getHWID()
 * val generated = keySystem.generateKey()          // plaintext key, returned once
 * val status = keySystem.verifyKey(generated.key)  // server-side decision
 * ```
 *
 * All suspend functions perform network I/O on [Dispatchers.IO]; callers may
 * invoke them from any dispatcher.
 */
class KeySystem private constructor(
    private val api: ApiClient,
    private val identity: DeviceIdentity,
    private val context: Context,
) {

    /** Stable, non-restricted identifier for this installation. */
    suspend fun getHWID(): String = withContext(Dispatchers.IO) { identity.hardwareId(context) }

    /** Generate a new key bound to this HWID. The plaintext key is returned once. */
    suspend fun generateKey(options: GenerateKeyOptions = GenerateKeyOptions()): GeneratedKey =
        api.generateKey(options)

    /** Activate a previously generated pending key. */
    suspend fun activateKey(key: String, options: ActivateKeyOptions = ActivateKeyOptions()): KeyStatus =
        api.activateKey(key, options)

    /** Ask the server whether [key] is valid for this device. */
    suspend fun verifyKey(key: String): VerificationResult = api.verifyKey(key)

    /** Convenience wrapper around [verifyKey] returning a Boolean. */
    suspend fun isKeyValid(key: String): Boolean = api.isKeyValid(key)

    /** Current lifecycle state of a key owned by this device. */
    suspend fun getStatus(keyId: String? = null): KeyStatus = api.status(keyId)

    /** Extend the TTL or rotate the key, per [options]. */
    suspend fun refreshKey(
        keyId: String? = null,
        key: String? = null,
        options: RefreshOptions = RefreshOptions(),
    ): RefreshResult = api.refreshKey(keyId, key, options)

    /** Revoke a key. Revocation is final and server-side. */
    suspend fun revokeKey(keyId: String? = null, key: String? = null, options: RevokeOptions = RevokeOptions()) {
        api.revokeKey(keyId, key, options)
    }

    companion object {
        /** Configuration for [initialize]. */
        data class Config(
            /** HTTPS origin of the API, for example `https://api.example.com`. */
            val baseUrl: String,
            /** Set true only for local development against a plaintext server. */
            val allowInsecureTransport: Boolean = false,
            /** Optional app version sent with device registration. */
            val appVersion: String? = null,
        ) {
            init {
                require(baseUrl.isNotBlank()) { "baseUrl must not be blank" }
                if (!allowInsecureTransport) {
                    require(baseUrl.startsWith("https://")) { "baseUrl must use HTTPS" }
                }
            }
        }

        /** Create the singleton SDK instance bound to [context]. */
        fun initialize(context: Context, config: Config): KeySystem {
            val identity = DeviceIdentity
            val keystore = AndroidKeystoreKeyStore(context.applicationContext)
            val transport = OkHttpTransport()
            val client = ApiClient(
                baseUrl = config.baseUrl,
                transport = transport,
                keystore = keystore,
                hardwareId = { identity.hardwareId(context.applicationContext) },
            )
            return KeySystem(client, identity, context.applicationContext)
        }
    }
}
