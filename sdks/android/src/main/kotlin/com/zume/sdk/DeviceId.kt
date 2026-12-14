package com.zume.sdk

import java.util.UUID

/**
 * Generates a client-side device identifier. The identifier is a UUID owned by
 * the application install; it is not derived from hardware.
 */
object ZumeDeviceId {
    fun new(): String = UUID.randomUUID().toString()
}
