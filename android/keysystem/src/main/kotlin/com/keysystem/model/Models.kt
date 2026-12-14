package com.keysystem.model

import kotlinx.serialization.KSerializer
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import java.time.Instant

/**
 * ISO-8601 serializer for nullable timestamps. The API emits RFC 3339 strings
 * (for example `2026-12-14T18:30:00.123456+00:00`); kotlinx.serialization has
 * no built-in mapping for `java.time.Instant`.
 */
object InstantSerializer : KSerializer<Instant?> {
    override val descriptor = PrimitiveSerialDescriptor("java.time.Instant", PrimitiveKind.STRING)

    override fun serialize(encoder: Encoder, value: Instant?) {
        if (value == null) encoder.encodeNull() else encoder.encodeString(value.toString())
    }

    override fun deserialize(decoder: Decoder): Instant? =
        decoder.decodeNullableString()?.let { Instant.parse(it) }
}

/** Options for [com.keysystem.KeySystem.generateKey]. */
@Serializable
data class GenerateKeyOptions(
    val activate: Boolean = true,
    @SerialName("ttl_hours") val ttlHours: Int? = null,
    val replace: Boolean = true,
)

/** Result of a successful key generation. `key` is returned exactly once. */
@Serializable
data class GeneratedKey(
    @SerialName("key_id") val keyId: String,
    val key: String,
    val status: KeyStatusValue,
    @SerialName("key_prefix") val keyPrefix: String,
    val format: String,
    @SerialName("activated_at") @Serializable(with = InstantSerializer::class) val activatedAt: Instant? = null,
    @SerialName("expires_at") @Serializable(with = InstantSerializer::class) val expiresAt: Instant? = null,
    @SerialName("remaining_seconds") val remainingSeconds: Long? = null,
)

/** Options for [com.keysystem.KeySystem.activateKey]. */
@Serializable
data class ActivateKeyOptions(@SerialName("ttl_hours") val ttlHours: Int? = null)

/** Outcome of [com.keysystem.KeySystem.verifyKey]. */
@Serializable
data class VerificationResult(
    val valid: Boolean,
    val reason: String? = null,
    @SerialName("key_id") val keyId: String? = null,
    val status: KeyStatusValue? = null,
    @SerialName("expires_at") @Serializable(with = InstantSerializer::class) val expiresAt: Instant? = null,
    @SerialName("remaining_seconds") val remainingSeconds: Long? = null,
    @SerialName("key_prefix") val keyPrefix: String? = null,
)

/** Snapshot of a key's lifecycle state. */
@Serializable
data class KeyStatus(
    @SerialName("key_id") val keyId: String,
    val status: KeyStatusValue,
    @SerialName("key_prefix") val keyPrefix: String,
    val format: String,
    @SerialName("activated_at") @Serializable(with = InstantSerializer::class) val activatedAt: Instant? = null,
    @SerialName("expires_at") @Serializable(with = InstantSerializer::class) val expiresAt: Instant? = null,
    @SerialName("remaining_seconds") val remainingSeconds: Long? = null,
    @SerialName("revoked_at") @Serializable(with = InstantSerializer::class) val revokedAt: Instant? = null,
    @SerialName("revoked_reason") val revokedReason: String? = null,
    @SerialName("last_verified_at") @Serializable(with = InstantSerializer::class) val lastVerifiedAt: Instant? = null,
    @SerialName("verify_count") val verifyCount: Long = 0,
)

/** Options for [com.keysystem.KeySystem.refreshKey]. */
@Serializable
data class RefreshOptions(
    val mode: RefreshMode = RefreshMode.EXTEND,
    @SerialName("ttl_hours") val ttlHours: Int? = null,
)

/** Result of extending or rotating a key. */
@Serializable
data class RefreshResult(
    @SerialName("key_id") val keyId: String,
    val mode: RefreshMode,
    val status: KeyStatusValue,
    @SerialName("expires_at") @Serializable(with = InstantSerializer::class) val expiresAt: Instant? = null,
    @SerialName("remaining_seconds") val remainingSeconds: Long,
    val key: String? = null,
    @SerialName("replaced_key_id") val replacedKeyId: String? = null,
)

/** Options for [com.keysystem.KeySystem.revokeKey]. */
@Serializable
data class RevokeOptions(val reason: String? = null)

@Serializable
enum class KeyStatusValue {
    @SerialName("pending") PENDING,
    @SerialName("active") ACTIVE,
    @SerialName("expired") EXPIRED,
    @SerialName("revoked") REVOKED,
}

@Serializable
enum class RefreshMode {
    @SerialName("extend") EXTEND,
    @SerialName("rotate") ROTATE,
}
