package com.keysystem.model

import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Guards the wire contract: the API emits lowercase lifecycle values
 * (`pending`, `active`, `expired`, `revoked`) and lowercase refresh modes.
 * The enum constants stay uppercase for Kotlin callers; the JSON names live in
 * `@SerialName`.
 */
class ModelsTest {

    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun decodesLowercaseKeyStatuses() {
        val payload = """
            {
              "key_id": "11111111-1111-4111-8111-111111111111",
              "status": "active",
              "key_prefix": "ABCD",
              "format": "4x4-crockford",
              "activated_at": "2026-12-14T18:30:00.123456Z",
              "expires_at": "2026-12-15T18:30:00Z",
              "remaining_seconds": 86340,
              "revoked_at": null,
              "revoked_reason": null,
              "last_verified_at": null,
              "verify_count": 3
            }
        """.trimIndent()

        val status = json.decodeFromString<KeyStatus>(payload)
        assertEquals(KeyStatusValue.ACTIVE, status.status)
        assertEquals(86340L, status.remainingSeconds)
        assertEquals(3L, status.verifyCount)
        assertEquals("ABCD", status.keyPrefix)
    }

    @Test
    fun decodesRefreshModes() {
        val payload = """
            {
              "key_id": "11111111-1111-4111-8111-111111111111",
              "mode": "rotate",
              "status": "active",
              "expires_at": "2026-12-14T19:30:00Z",
              "remaining_seconds": 3600,
              "key": "AAAA-BBBB-CCCC-DDDD",
              "replaced_key_id": null
            }
        """.trimIndent()

        val result = json.decodeFromString<RefreshResult>(payload)
        assertEquals(RefreshMode.ROTATE, result.mode)
        assertEquals("AAAA-BBBB-CCCC-DDDD", result.key)
    }
}
