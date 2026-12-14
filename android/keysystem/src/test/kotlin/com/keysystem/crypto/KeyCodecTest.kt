package com.keysystem.crypto

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class KeyCodecTest {

    private val format = KeyCodec.DEFAULT_FORMAT

    @Test
    fun generateProducesFormattedKeysWithFullEntropyAlphabet() {
        repeat(50) {
            val key = KeyCodec.generate(format)
            assertEquals("XXXX-XXXX-XXXX-XXXX".length, key.length)
            assertEquals(key, key.uppercase())
            assertTrue(key.none { it in "ILOU" })
            assertEquals(key.replace("-", ""), KeyCodec.normalize(key, format))
        }
    }

    @Test
    fun normalizeAcceptsSeparatorsAndRejectsAmbiguousCharacters() {
        assertEquals("ABCDEFGHJKMNPQRS", KeyCodec.normalize("abcd-efgh-jkmn-pqrs", format))
        assertEquals("ABCDEFGHJKMNPQRS", KeyCodec.normalize("AB CD EF GH JK MN PQ RS", format))
        assertFailsWith<KeyFormatException> { KeyCodec.normalize("abcd-efgh-ijkl-mnop", format) }
        assertFailsWith<KeyFormatException> { KeyCodec.normalize("ABC", format) }
        assertFailsWith<KeyFormatException> { KeyCodec.normalize("ABCDEFGHJKMNPQUA", format) }
    }

    @Test
    fun hashIsStableAndPepperBound() {
        val pepper = ByteArray(32) { 7 }
        val first = KeyCodec.keyHash("ABCDEFGHJKMNPQRS", pepper)
        assertEquals(first, KeyCodec.keyHash("ABCDEFGHJKMNPQRS", pepper))
        assertTrue(first != KeyCodec.keyHash("ABCDEFGHJKMNPQRS", ByteArray(32) { 8 }))
        assertEquals(64, first.length)
    }

    @Test
    fun keyPrefixIsNotSecret() {
        assertEquals("ABCD", KeyCodec.keyPrefix("ABCDEFGHJKMNPQRS", format))
    }
}
