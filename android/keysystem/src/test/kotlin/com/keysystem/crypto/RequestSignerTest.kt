package com.keysystem.crypto

import com.keysystem.KeySystemException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class RequestSignerTest {

    @Test
    fun canonicalRequestMatchesServerFormat() {
        val canonical = RequestSigner.canonicalRequest(
            "POST",
            "/api/key/verify",
            "",
            "{\"key\":\"ABCD\"}".toByteArray(),
            1_700_000_000_000L,
            "nonce-value",
        )
        val lines = canonical.split("\n")
        assertEquals(7, lines.size)
        assertEquals("KEYSYSTEM-REQUEST-V1", lines[0])
        assertEquals("POST", lines[1])
        assertEquals("/api/key/verify", lines[2])
        assertEquals("", lines[3])
        assertEquals(KeyCodec.sha256Hex("{\"key\":\"ABCD\"}".toByteArray()), lines[4])
        assertEquals("1700000000000", lines[5])
        assertEquals("nonce-value", lines[6])
    }

    @Test
    fun canonicalChallengeIncludesDomainSeparator() {
        assertEquals("KEYSYSTEM-CHALLENGE-V1\nchallenge-value", RequestSigner.canonicalChallenge("challenge-value"))
    }

    @Test
    fun derSignatureIsConvertedToP1363() {
        // SEQUENCE { INTEGER 0x01, INTEGER 0x02 } encoded by hand.
        val der = byteArrayOf(
            0x30, 0x06,
            0x02, 0x01, 0x01,
            0x02, 0x01, 0x02,
        )
        val raw = RequestSigner.derToP1363(der)
        assertEquals(64, raw.size)
        assertEquals(0x01, raw[31].toInt() and 0xFF)
        assertEquals(0x02, raw[63].toInt() and 0xFF)
        assertEquals(0, raw[0].toInt() and 0xFF)
    }

    @Test
    fun derReaderRejectsTruncatedInput() {
        assertFailsWith<KeySystemException> { RequestSigner.derToP1363(byteArrayOf(0x30, 0x02, 0x02, 0x01)) }
    }

    @Test
    fun derReaderRejectsOversizedComponent() {
        val der = byteArrayOf(0x30, 0x42, 0x02, 0x41, 0x00, 0x01, 0x02, 0x01, 0x01)
        assertFailsWith<KeySystemException> { RequestSigner.derToP1363(der) }
    }

    @Test
    fun derReaderAcceptsLeadingZeroByte() {
        val der = byteArrayOf(
            0x30, 0x08,
            0x02, 0x02, 0x00, 0x01,
            0x02, 0x02, 0x00, 0x02,
        )
        val raw = RequestSigner.derToP1363(der)
        assertEquals(0x01, raw[31].toInt() and 0xFF)
        assertEquals(0x02, raw[63].toInt() and 0xFF)
        assertTrue(raw.slice(0 until 31).all { it.toInt() == 0 })
    }
}
