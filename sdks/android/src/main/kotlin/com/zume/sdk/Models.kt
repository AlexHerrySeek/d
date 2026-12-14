package com.zume.sdk

/** Platforms accepted by the ZUME API. */
enum class ZumePlatform(val wireName: String) {
    ANDROID("android"),
    IOS("ios"),
    WEB("web"),
}

/** Result of a successful device registration. */
data class RegistrationResult(
    val deviceId: String,
    val deviceToken: String,
    val platform: String,
    val appId: String?,
    val registeredAt: String?,
)

/**
 * A single checkpoint step returned by the server.
 *
 * The REST contract names these `position` and `name`; [order] and [title] are
 * kept as aliases so existing call sites keep compiling.
 */
data class CheckpointStep(
    val id: String,
    val position: Int,
    val name: String,
    val description: String,
    val required: Boolean,
    val type: String = "confirm",
    val config: Map<String, Any?>? = null,
) {
    /** Alias for [position] — prefer [position]. */
    val order: Int get() = position

    /** Alias for [name] — prefer [name]. */
    val title: String get() = name
}

/** Checkpoint session returned by `/api/checkpoint/create`. */
data class CheckpointSession(
    val sessionId: String,
    val steps: List<CheckpointStep>,
    val expiresAt: String,
    val redirectUrl: String,
)

/** Checkpoint progress returned by `/api/checkpoint/status`. */
data class CheckpointStatus(
    val sessionId: String,
    val completedCheckpointIds: List<String>,
    val pendingCheckpointIds: List<String>,
    val expiresAt: String,
    val complete: Boolean,
)

/** Key state returned by `/api/key/status`. */
data class KeyStatus(
    val id: String,
    val status: String,
    val keyHint: String?,
    val createdAt: String?,
    val activatedAt: String?,
    val expiresAt: String?,
    val remainingMs: Long?,
    val key: String? = null,
) {
    /** Alias for [keyHint] — prefer [keyHint]. */
    val maskedKey: String? get() = keyHint
}

/** One entry in `/api/key/history`. */
data class KeyHistoryEntry(
    val id: String,
    val keyId: String?,
    val event: String,
    val success: Boolean,
    val createdAt: String?,
    val metadata: Map<String, Any?>,
)

/** Result of `activate` or `completeCheckpoints`. */
data class KeyResult(
    val key: String,
    val keyId: String?,
    val status: String,
    val expiresAt: String?,
    val remainingMs: Long?,
)

/** Result of `refresh`. */
data class KeyRefresh(
    val keyId: String,
    val status: String,
    val expiresAt: String?,
    val remainingMs: Long?,
)

/** Device record returned by status/verify endpoints. */
data class DeviceStatus(
    val id: String,
    val platform: String,
    val status: String,
    val appId: String?,
    val registeredAt: String?,
    val lastSeenAt: String?,
    val keyBound: Boolean,
)

/** Callback used by checkpoint implementations to report step completion. */
fun interface CheckpointCompletionListener {
    fun onCompleted(stepId: String)
}
