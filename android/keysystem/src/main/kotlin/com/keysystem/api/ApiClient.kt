package com.keysystem.api

import com.keysystem.KeySystemException
import com.keysystem.crypto.RequestSigner
import com.keysystem.model.ActivateKeyOptions
import com.keysystem.model.GeneratedKey
import com.keysystem.model.KeyStatus
import com.keysystem.model.RefreshOptions
import com.keysystem.model.RefreshResult
import com.keysystem.model.RevokeOptions
import com.keysystem.model.VerificationResult
import com.keysystem.network.HttpResponse
import com.keysystem.network.HttpTransport
import com.keysystem.storage.AndroidKeystoreKeyStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Decodable
import kotlinx.serialization.json.Json
import org.json.JSONObject
import java.net.URLEncoder
import java.time.Instant
import android.util.Base64

/**
 * Fully signed HTTP client for the reference API.
 *
 * The class owns the device-token lifecycle: the first authenticated call
 * obtains a challenge, signs it with the Keystore key, exchanges the challenge
 * for a short-lived bearer token, and caches that token in memory. Tokens are
 * deliberately not written to disk; a cold start simply re-runs the challenge.
 */
class ApiClient(
    private val baseUrl: String,
    private val transport: HttpTransport,
    private val keystore: AndroidKeystoreKeyStore,
    private val hardwareId: () -> String,
) {

    private var token: String? = null
    private var tokenExpiresAt: Long = 0L

    /** Current bearer token, or null before the first authenticated call. */
    val sessionToken: String?
        get() = token

    suspend fun generateKey(options: GenerateKeyOptions = GenerateKeyOptions()): GeneratedKey {
        val payload = JSONObject()
            .put("activate", options.activate)
            .put("replace", options.replace)
            .also { body -> options.ttlHours?.let { body.put("ttl_hours", it) } }
        return parse(send("POST", "/api/key/generate", body = payload.toString()))
    }

    suspend fun activateKey(key: String, options: ActivateKeyOptions = ActivateKeyOptions()): KeyStatus {
        val payload = JSONObject().put("key", key)
        options.ttlHours?.let { payload.put("ttl_hours", it) }
        return parse(send("POST", "/api/key/activate", body = payload.toString()))
    }

    suspend fun verifyKey(key: String): VerificationResult {
        val payload = JSONObject().put("key", key)
        return parse(send("POST", "/api/key/verify", body = payload.toString()))
    }

    suspend fun isKeyValid(key: String): Boolean = verifyKey(key).valid

    suspend fun status(keyId: String? = null): KeyStatus {
        val query = keyId?.let { "key_id=" + URLEncoder.encode(it, "UTF-8") }.orEmpty()
        return parse(send("GET", "/api/key/status", query = query))
    }

    suspend fun refreshKey(
        keyId: String? = null,
        key: String? = null,
        options: RefreshOptions = RefreshOptions(),
    ): RefreshResult {
        require(keyId != null || key != null) { "keyId or key is required" }
        require(!(keyId != null && key != null)) { "provide either keyId or key, not both" }
        val payload = JSONObject().put("mode", options.mode.name.lowercase())
        keyId?.let { payload.put("key_id", it) }
        key?.let { payload.put("key", it) }
        options.ttlHours?.let { payload.put("ttl_hours", it) }
        return parse(send("POST", "/api/key/refresh", body = payload.toString()))
    }

    suspend fun revokeKey(keyId: String? = null, key: String? = null, options: RevokeOptions = RevokeOptions()) {
        require(keyId != null || key != null) { "keyId or key is required" }
        val payload = JSONObject()
        keyId?.let { payload.put("key_id", it) }
        key?.let { payload.put("key", it) }
        options.reason?.let { payload.put("reason", it) }
        ensureSuccess(send("POST", "/api/key/revoke", body = payload.toString()))
    }

    // --- internals -----------------------------------------------------

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    private suspend fun send(
        method: String,
        path: String,
        query: String = "",
        body: String? = null,
    ): HttpResponse = withContext(Dispatchers.IO) {
        if (token == null || tokenExpiresAt <= System.currentTimeMillis() + 60_000) {
            authenticate()
        }
        executeSigned(method, path, query, body)
    }

    private fun executeSigned(method: String, path: String, query: String, body: String?): HttpResponse {
        val bytes = body?.toByteArray(Charsets.UTF_8) ?: ByteArray(0)
        val timestampMs = System.currentTimeMillis()
        val nonce = randomNonce()
        val canonical = RequestSigner.canonicalRequest(method, path, query, bytes, timestampMs, nonce)
        val signature = keystore.sign(canonical.toByteArray(Charsets.UTF_8))
        val headers = linkedMapOf(
            "Content-Type" to "application/json",
            "X-Key-System-Timestamp" to timestampMs.toString(),
            "X-Key-System-Nonce" to nonce,
            "X-Key-System-Signature" to base64Url(signature),
        )
        token?.let { headers["Authorization"] = "Bearer $it" }
        return transport.execute(method, buildUrl(path, query), headers, body)
    }

    private fun authenticate() {
        val hwid = hardwareId()
        val challengePayload = JSONObject().put("hwid", hwid).toString()
        val challenge = ensureSuccess(
            transport.execute("POST", buildUrl("/api/device/challenge"), jsonHeaders(), challengePayload),
        )
        val rawChallenge = challenge.getString("challenge")
        val signature = keystore.sign(RequestSigner.canonicalChallenge(rawChallenge).toByteArray(Charsets.US_ASCII))
        val verifyPayload = JSONObject()
            .put("hwid", hwid)
            .put("challenge_id", challenge.getString("challenge_id"))
            .put("challenge", rawChallenge)
            .put("signature", base64Url(signature))
            .toString()
        val verified = ensureSuccess(
            transport.execute("POST", buildUrl("/api/device/verify"), jsonHeaders(), verifyPayload),
        )
        token = verified.getString("token")
        tokenExpiresAt = Instant.parse(verified.getString("expires_at")).toEpochMilli()
    }

    private fun ensureSuccess(response: HttpResponse): JSONObject {
        if (response.status !in 200..299) {
            throw KeySystemException(
                code = parseCode(response.body),
                message = parseDetail(response.body) ?: "Request failed with HTTP ${response.status}",
                httpStatus = response.status,
            )
        }
        return if (response.body.isBlank()) JSONObject() else JSONObject(response.body)
    }

    private inline fun <reified T: Decodable> parse(response: HttpResponse): T {
        val body = ensureSuccess(response)
        return json.decodeFromString<T>(body.toString())
    }

    private fun parseCode(body: String): String =
        runCatching { JSONObject(body).optString("code", "HTTP_ERROR") }.getOrDefault("HTTP_ERROR")

    private fun parseDetail(body: String): String? =
        runCatching { JSONObject(body).optString("detail").takeIf { it.isNotBlank() } }.getOrNull()

    private fun buildUrl(path: String, query: String = ""): String =
        "${baseUrl.trimEnd('/')}$path${if (query.isNotEmpty()) "?$query" else ""}"

    private fun jsonHeaders(): Map<String, String> = mapOf("Content-Type" to "application/json")

    private fun randomNonce(): String {
        val bytes = ByteArray(32)
        java.security.SecureRandom().nextBytes(bytes)
        return base64Url(bytes)
    }

    private fun base64Url(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
}
