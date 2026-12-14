package com.zume.sdk

import org.json.JSONArray
import org.json.JSONObject
import java.net.http.HttpResponse

/**
 * Typed client for the ZUME HWID key system.
 *
 * The client never performs key checks locally: expiry, revocation and
 * checkpoint completion are always enforced by the server. Call
 * [register] once per device, persist the returned token through [TokenStore],
 * then use [createCheckpointSession] / [completeCheckpoints] to obtain a key.
 */
class ZumeClient(
    private val baseUrl: String,
    private val appId: String? = null,
    private val platform: ZumePlatform = ZumePlatform.ANDROID,
    private val transport: ZumeTransport = ZumeTransport(baseUrl),
    private val tokenStore: TokenStore = InMemoryTokenStore(),
) {

    private val clientVersion: String? = null

    val deviceToken: String? get() = tokenStore.read()

    suspend fun register(
        deviceId: String,
        hwid: String,
        appId: String? = this.appId,
        clientVersion: String? = this.clientVersion,
    ): RegistrationResult {
        val payload = buildMap<String, Any?> {
            put("deviceId", deviceId)
            put("hwid", hwid)
            put("platform", platform.wireName)
            if (appId != null) put("appId", appId)
            if (clientVersion != null) put("clientVersion", clientVersion)
        }
        val response = transport.request("POST", "/api/device/register", body = payload)
        val json = parseObject(response)
        val token = json["deviceToken"] as? String
        if (token != null) tokenStore.write(token)
        val app = json["app"] as? Map<*, *>
        return RegistrationResult(
            deviceId = (json["deviceId"] as? String) ?: deviceId,
            deviceToken = token ?: tokenStore.read() ?: "",
            platform = (json["platform"] as? String) ?: platform.wireName,
            appId = appId ?: (app?.get("id") as? String),
            registeredAt = json["registeredAt"] as? String,
        )
    }

    suspend fun createCheckpointSession(
        deviceId: String,
        appId: String? = this.appId,
    ): CheckpointSession {
        val payload = buildMap<String, Any?> {
            put("deviceId", deviceId)
            if (appId != null) put("appId", appId)
        }
        val json = parseObject(transport.request("POST", "/api/checkpoint/create", body = payload))
        if (json["alreadyHasKey"] == true) {
            val existing = json["key"] as? Map<*, *> ?: emptyMap<String, Any?>()
            throw KeyAlreadyIssued(existing)
        }
        val steps = (json["steps"] as? List<*>)?.mapNotNull { item ->
            val map = item as? Map<*, *> ?: return@mapNotNull null
            CheckpointStep(
                id = map["id"] as? String ?: "",
                position = (map["position"] as? Number)?.toInt() ?: 0,
                name = (map["name"] as? String) ?: (map["title"] as? String) ?: "",
                description = map["description"] as? String ?: "",
                required = (map["required"] as? Boolean) ?: true,
                type = (map["type"] as? String) ?: "confirm",
                config = (map["config"] as? Map<*, *>)?.entries?.associate { it.key.toString() to it.value },
            )
        }.orEmpty()
        return CheckpointSession(
            sessionId = json["sessionId"] as? String ?: "",
            steps = steps,
            expiresAt = json["expiresAt"] as? String ?: "",
            redirectUrl = json["redirectUrl"] as? String ?: "",
        )
    }

    /** Completes every required step and returns the activated key. */
    suspend fun completeCheckpoints(
        sessionId: String,
        deviceId: String,
        clientNonce: String? = null,
        onStepCompleted: CheckpointCompletionListener? = null,
    ): KeyResult {
        val payload = buildMap<String, Any?> {
            put("sessionId", sessionId)
            put("deviceId", deviceId)
            if (clientNonce != null) put("clientNonce", clientNonce)
        }
        val json = parseObject(transport.request("POST", "/api/checkpoint/complete", body = payload))
        val key = json["key"] as? String
        if (key != null) {
            return KeyResult(
                key = key,
                keyId = json["keyId"] as? String,
                status = (json["keyStatus"] as? String) ?: (json["status"] as? String) ?: "active",
                expiresAt = json["expiresAt"] as? String,
                remainingMs = (json["remainingMs"] as? Number)?.toLong(),
            )
        }
        // The completion endpoint confirms the checkpoint but returns no
        // plaintext; the active key is read back from the status endpoint.
        val status = getKeyStatus(deviceId)
        val material = status.key
            ?: throw ZumeException(500, "MISSING_KEY", "The server completed checkpoints without a key.")
        return KeyResult(
            key = material,
            keyId = status.id.ifEmpty { json["keyId"] as? String ?: "" },
            status = status.status,
            expiresAt = status.expiresAt,
            remainingMs = status.remainingMs,
        )
    }

    suspend fun getKeyStatus(deviceId: String): KeyStatus {
        val encoded = java.net.URLEncoder.encode(deviceId, "UTF-8")
        val json = parseObject(transport.request("GET", "/api/key/status?deviceId=$encoded"))
        return KeyStatus(
            id = json["keyId"] as? String ?: "",
            status = json["status"] as? String ?: "pending",
            keyHint = json["keyHint"] as? String,
            createdAt = null,
            activatedAt = json["activatedAt"] as? String,
            expiresAt = json["expiresAt"] as? String,
            remainingMs = (json["remainingMs"] as? Number)?.toLong(),
            key = json["key"] as? String,
        )
    }

    suspend fun activateKey(key: String, deviceId: String): KeyResult {
        val payload = mapOf("key" to key, "deviceId" to deviceId)
        val json = parseObject(transport.request("POST", "/api/key/activate", body = payload))
        return KeyResult(
            key = key,
            keyId = json["keyId"] as? String,
            status = (json["status"] as? String) ?: "active",
            expiresAt = json["expiresAt"] as? String,
            remainingMs = (json["remainingMs"] as? Number)?.toLong(),
        )
    }

    suspend fun refreshKey(key: String, deviceId: String, reason: String? = null): KeyRefresh {
        val payload = buildMap<String, Any?> {
            put("key", key)
            put("deviceId", deviceId)
            if (reason != null) put("reason", reason)
        }
        val json = parseObject(transport.request("POST", "/api/key/refresh", body = payload))
        return KeyRefresh(
            keyId = json["keyId"] as? String ?: "",
            status = (json["status"] as? String) ?: "active",
            expiresAt = json["expiresAt"] as? String,
            remainingMs = (json["remainingMs"] as? Number)?.toLong(),
        )
    }

    suspend fun revokeKey(deviceId: String, reason: String? = null) {
        val payload = buildMap<String, Any?> {
            put("deviceId", deviceId)
            if (reason != null) put("reason", reason)
        }
        transport.request("POST", "/api/key/revoke", body = payload)
    }

    suspend fun verifyKey(key: String, deviceId: String): Boolean {
        val payload = mapOf("key" to key, "deviceId" to deviceId)
        val json = parseObject(transport.request("POST", "/api/key/verify", body = payload))
        return json["valid"] == true
    }

    suspend fun getHistory(deviceId: String, limit: Int = 25): List<KeyHistoryEntry> {
        val json = parseObject(
            transport.request(
                "GET",
                "/api/key/history?deviceId=${java.net.URLEncoder.encode(deviceId, "UTF-8")}&limit=$limit",
            ),
        )
        return (json["history"] as? List<*>)?.mapNotNull { item ->
            val map = item as? Map<*, *> ?: return@mapNotNull null
            KeyHistoryEntry(
                id = map["id"] as? String ?: "",
                keyId = map["key_id"] as? String,
                event = map["event"] as? String ?: "",
                success = map["success"] as? Boolean ?: true,
                createdAt = map["created_at"] as? String,
                metadata = (map["metadata"] as? Map<*, *>)?.entries?.associate {
                    (it.key as? String ?: "detail") to (it.value as Any?)
                } ?: emptyMap(),
            )
        }.orEmpty()
    }

    suspend fun resetDevice(deviceId: String): RegistrationResult {
        val payload = mapOf("deviceId" to deviceId)
        val json = parseObject(transport.request("POST", "/api/device/reset", body = payload))
        val token = json["deviceToken"] as? String ?: throw ZumeException(500, "MISSING_TOKEN", "Reset did not return a token.")
        tokenStore.write(token)
        return RegistrationResult(
            deviceId = (json["deviceId"] as? String) ?: deviceId,
            deviceToken = token,
            platform = platform.wireName,
            appId = appId,
            registeredAt = null,
        )
    }

    fun logout() = tokenStore.clear()
}

/** Thrown when a checkpoint session reports that the device already holds a key. */
class KeyAlreadyIssued(val key: Map<String, Any?>) : Exception("A key is already issued for this device.")

private fun parseObject(response: HttpResponse<String>): Map<String, Any?> {
    val body = response.body()
    val parsed: Map<String, Any?> = try {
        JSONObject(body).toMap()
    } catch (_: Exception) {
        emptyMap()
    }
    if (response.statusCode() !in 200..299) {
        throw ZumeException.fromEnvelope(response.statusCode(), parsed)
    }
    return parsed
}

private fun JSONObject.toMap(): Map<String, Any?> = keys().asSequence().associateWith { key ->
    when (val value = opt(key)) {
        null, JSONObject.NULL -> null
        is JSONObject -> value.toMap()
        is JSONArray -> (0 until length()).map { item ->
            when (val entry = opt(it)) {
                null, JSONObject.NULL -> null
                is JSONObject -> entry.toMap()
                is JSONArray -> entry.toList()
                else -> entry
            }
        }
        else -> value
    }
}

private fun JSONArray.toList(): List<Any?> = (0 until length()).map { index ->
    when (val entry = opt(index)) {
        null, JSONObject.NULL -> null
        is JSONObject -> entry.toMap()
        is JSONArray -> entry.toList()
        else -> entry
    }
}
