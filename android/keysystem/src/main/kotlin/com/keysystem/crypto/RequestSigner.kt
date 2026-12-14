package com.keysystem.crypto

import com.keysystem.KeySystemException
import java.security.Signature

/**
 * Canonical request signing for device-authenticated API calls.
 *
 * The signed string must match `keysystem.crypto.signature.canonical_request`
 * byte for byte:
 *
 * `KEYSYSTEM-REQUEST-V1\n{METHOD}\n{PATH}\n{QUERY}\n{SHA256(body) hex}\n{TIMESTAMP_MS}\n{NONCE}`
 *
 * Device keys are ECDSA P-256. Android Keystore produces DER signatures, so the
 * library converts them to the IEEE P-1363 (`r || s`) form used on the wire.
 */
object RequestSigner {

    const val REQUEST_DOMAIN: String = "KEYSYSTEM-REQUEST-V1"
    const val CHALLENGE_DOMAIN: String = "KEYSYSTEM-CHALLENGE-V1"

    fun canonicalChallenge(challenge: String): String = "$CHALLENGE_DOMAIN\n$challenge"

    fun canonicalRequest(
        method: String,
        path: String,
        query: String,
        body: ByteArray,
        timestampMs: Long,
        nonce: String,
    ): String = buildString {
        append(REQUEST_DOMAIN).append('\n')
        append(method.uppercase()).append('\n')
        append(path).append('\n')
        append(query).append('\n')
        append(KeyCodec.sha256Hex(body)).append('\n')
        append(timestampMs).append('\n')
        append(nonce)
    }

    /**
     * Sign [canonical] with an Android Keystore EC key and return the raw
     * 64-byte `r || s` signature expected by the server.
     */
    fun signP256(signature: Signature, canonical: ByteArray): ByteArray {
        signature.update(canonical)
        return derToP1363(signature.sign())
    }

    /** Convert a DER ECDSA signature (`SEQUENCE { INTEGER r, INTEGER s }`) to P-1363. */
    fun derToP1363(der: ByteArray): ByteArray {
        val sequence = DerReader(der)
        sequence.readSequenceLength()
        val r = padLeft32(sequence.readInteger())
        val s = padLeft32(sequence.readInteger())
        return r + s
    }

    private fun padLeft32(value: ByteArray): ByteArray {
        if (value.size > 32) {
            throw KeySystemException("SIGNATURE_FORMAT", "ECDSA signature component is too large")
        }
        if (value.size == 32) return value
        return ByteArray(32 - value.size) + value
    }

        private class DerReader(private val bytes: ByteArray) {
        private var offset = 0

        /** Consume the `SEQUENCE` tag and its length header. */
        fun readSequenceLength(): Int {
            expect(0x30)
            return readLength()
        }

        fun readInteger(): ByteArray {
            expect(0x02)
            val length = readLength()
            if (length <= 0 || offset + length > bytes.size) {
                throw KeySystemException("SIGNATURE_FORMAT", "malformed DER integer")
            }
            val value = bytes.copyOfRange(offset, offset + length)
            offset += length
            // Strip the optional leading zero that keeps a positive integer
            // positive; left-pad later to exactly 32 bytes.
            var start = 0
            while (
                start < value.size - 1 &&
                value[start].toInt() == 0 &&
                (value[start + 1].toInt() and 0x80) == 0
            ) {
                start += 1
            }
            return value.copyOfRange(start, value.size)
        }

        private fun expect(tag: Int) {
            if (offset >= bytes.size || bytes[offset].toInt() != tag) {
                throw KeySystemException("SIGNATURE_FORMAT", "malformed DER structure")
            }
            offset += 1
        }

        private fun readLength(): Int {
            val first = bytes[offset++].toInt() and 0xFF
            if ((first and 0x80) == 0) return first
            val count = first and 0x7F
            if (count <= 0 || count > 4 || offset + count > bytes.size) {
                throw KeySystemException("SIGNATURE_FORMAT", "unsupported DER length")
            }
            var value = 0
            repeat(count) { value = (value shl 8) or (bytes[offset++].toInt() and 0xFF) }
            return value
        }
    }
}
