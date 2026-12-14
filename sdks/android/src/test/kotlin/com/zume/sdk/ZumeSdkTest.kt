package com.zume.sdk

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ZumeSdkTest {

    @Test
    fun `device identifiers are unique uuid v4 values`() {
        val first = ZumeDeviceId.new()
        val second = ZumeDeviceId.new()
        assertNotEquals(first, second)
        assertTrue(first.matches(Regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")))
    }

    @Test
    fun `error envelopes are mapped to typed exceptions`() {
        val exception = ZumeException.fromEnvelope(
            429,
            mapOf(
                "error" to mapOf(
                    "code" to "RATE_LIMITED",
                    "message" to "Too many requests.",
                    "details" to mapOf("retryAfter" to 30),
                ),
            ),
        )
        assertEquals(429, exception.statusCode)
        assertEquals("RATE_LIMITED", exception.code)
        assertEquals("Too many requests.", exception.message)
        assertEquals(30, exception.details?.get("retryAfter"))
    }
}
