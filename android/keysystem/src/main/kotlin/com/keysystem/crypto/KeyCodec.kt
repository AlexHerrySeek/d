package com.keysystem.crypto

import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Crockford-Base32 key codec.
 *
 * The default format is four groups of four characters (`XXXX-XXXX-XXXX-XXXX`).
 * The alphabet has exactly 32 characters, so every character carries five bits
 * of entropy. Generation consumes whole random bytes and emits five-bit groups;
 * no modulo reduction is used, which keeps the distribution unbiased.
 *
 * Keys are never logged or persisted in plaintext by the library. Callers
 * receive the key once from [KeySystem.generateKey] and own it from then on.
 */
object KeyCodec {

    const val CROCKFORD_ALPHABET: String = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

    /** Default four-by-four format. */
    val DEFAULT_FORMAT: KeyFormat = KeyFormat(groups = 4, charsPerGroup = 4)

    private const val HASH_CONTEXT: String = "keysystem-key-v1\u0000"

    /**
     * Validated key geometry. A format is rejected unless it uses the full
     * 32-character alphabet, which keeps the five-bit mapping exact.
     */
    data class KeyFormat(
        val groups: Int,
        val charsPerGroup: Int,
    ) {
        init {
            require(groups >= 1 && charsPerGroup >= 1) { "groups and charsPerGroup must be positive" }
            require(groups * charsPerGroup <= 128) { "key format is too long" }
        }

        val charCount: Int get() = groups * charsPerGroup

        /** Presentation pattern, e.g. `XXXX-XXXX-XXXX-XXXX`. */
        val pattern: String
            get() = List(groups) { "X".repeat(charsPerGroup) }.joinToString("-")
    }

    /**
     * Generate a uniformly distributed key for [format].
     *
     * Randomness comes from [SecureRandom], which is the only approved source
     * for key material on Android. The bit stream is consumed as five-bit
     * values; because the alphabet size is exactly 2^5 the mapping is unbiased.
     */
    fun generate(format: KeyFormat = DEFAULT_FORMAT): String {
        val byteCount = (format.charCount * 5 + 7) / 8
        val bytes = ByteArray(byteCount)
        SecureRandom().nextBytes(bytes)
        val alphabet = CROCKFORD_ALPHABET
        val chars = StringBuilder(format.charCount)
        var buffer = 0
        var bufferedBits = 0
        for (byte in bytes) {
            buffer = (buffer shl 8) or (byte.toInt() and 0xFF)
            bufferedBits += 8
            while (bufferedBits >= 5) {
                bufferedBits -= 5
                chars.append(alphabet[(buffer shr bufferedBits) and 0x1F])
                buffer = buffer and ((1 shl bufferedBits) - 1)
            }
        }
        require(chars.length == format.charCount) { "bit stream produced an unexpected key length" }
        return formatKey(chars.toString(), format)
    }

    /**
     * Return the canonical uppercase, separator-free form used by the server
     * for hashing and lookups.
     *
     * Hyphens and ASCII whitespace are accepted as presentation separators.
     * Ambiguous characters (I, L, O, U) are rejected rather than remapped: a
     * key copied with a typo should fail closed instead of silently becoming
     * a different valid key.
     */
    fun normalize(value: String, format: KeyFormat = DEFAULT_FORMAT): String {
        val compact = buildString(value.length) {
            for (character in value.uppercase()) {
                if (character != '-' && !character.isWhitespace()) {
                    append(character)
                }
            }
        }
        if (compact.length != format.charCount) {
            throw KeyFormatException("key length does not match the configured format")
        }
        for (character in compact) {
            if (character in "ILOU") {
                throw KeyFormatException("key contains ambiguous characters I, L, O or U")
            }
            if (character !in CROCKFORD_ALPHABET) {
                throw KeyFormatException("key contains characters outside the configured alphabet")
            }
        }
        return compact
    }

    /** Insert the presentation separators every [charsPerGroup] characters. */
    fun formatKey(normalized: String, format: KeyFormat = DEFAULT_FORMAT): String {
        if (normalized.length != format.charCount) {
            throw KeyFormatException("normalized key length does not match the configured format")
        }
        return normalized.chunked(format.charsPerGroup).joinToString("-")
    }

    /**
     * HMAC-SHA-256 over the normalized key.
     *
     * The server-side pepper means a stolen database cannot be brute-forced at
     * useful scale; the plaintext key itself is never stored.
     */
    fun keyHash(normalizedKey: String, pepper: ByteArray): String {
        require(pepper.size >= 32) { "key hash pepper must be at least 32 bytes" }
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(pepper, "HmacSHA256"))
        mac.update(HASH_CONTEXT.toByteArray(Charsets.US_ASCII))
        mac.update(normalizedKey.toByteArray(Charsets.US_ASCII))
        return toHex(mac.doFinal())
    }

    /** Non-secret display prefix, e.g. the first four characters. */
    fun keyPrefix(normalized: String, format: KeyFormat = DEFAULT_FORMAT): String {
        return normalized.take(minOf(4, format.charsPerGroup))
    }

    /** Lowercase hex encoding used for canonical request digests. */
    fun sha256Hex(data: ByteArray): String {
        return toHex(MessageDigest.getInstance("SHA-256").digest(data))
    }

    private fun toHex(bytes: ByteArray): String {
        val chars = CharArray(bytes.size * 2)
        val digits = "0123456789abcdef"
        for (index in bytes.indices) {
            val value = bytes[index].toInt() and 0xFF
            chars[index * 2] = digits[value ushr 4]
            chars[index * 2 + 1] = digits[value and 0x0F]
        }
        return String(chars)
    }
}

/** Raised when a key string is malformed or uses an ambiguous character. */
class KeyFormatException(message: String) : IllegalArgumentException(message)
