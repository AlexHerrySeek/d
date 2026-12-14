package com.zume.sdk

import android.content.Context
import android.os.Build
import android.provider.Settings
import java.io.File
import java.util.Locale

/**
 * Produces a stable, privacy-preserving HWID for the current installation.
 *
 * Android's `Settings.Secure.ANDROID_ID` is used when available. It is scoped to
 * the app signing key and device, and is not a hardware serial number. When it
 * is unavailable (for example on a simulator or a restricted build), the SDK
 * falls back to a random identifier persisted in the app's private storage.
 *
 * The returned value is an application-defined fingerprint. It is not an
 * attestation, a Play Integrity verdict or proof of physical hardware identity.
 */
object ZumeHardwareId {

    private const val FALLBACK_FILE = "zume_hwid"

    /** Returns the Android ID when it is a non-empty, non-default value. */
    fun androidId(context: Context): String? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // ANDROID_ID is unique per app-signing-key/device/user on O+.
            val value = Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
            if (!value.isNullOrBlank() && value != "0000000000000000") return value
        }
        return null
    }

    /**
     * Returns `android:<androidId>` when possible, otherwise a persisted random
     * value. The value is stable across process restarts on the same install.
     */
    fun stableHwid(context: Context): String {
        androidId(context)?.let { return "android:${it.lowercase(Locale.ROOT)}" }
        val existing = readFallback(context)
        if (existing != null) return "android:$existing"
        val generated = generateRandom()
        writeFallback(context, generated)
        return "android:$generated"
    }

    private fun fallbackFile(context: Context): File = File(context.applicationContext.filesDir, FALLBACK_FILE)

    private fun readFallback(context: Context): String? = try {
        fallbackFile(context).takeIf { it.isFile }?.readText()?.trim()?.takeIf { it.isNotEmpty() }
    } catch (_: Exception) {
        null
    }

    private fun writeFallback(context: Context, value: String) {
        try {
            fallbackFile(context).writeText(value)
        } catch (_: Exception) {
            // A read-only filesystem should not prevent registration; the
            // caller can supply an explicit HWID.
        }
    }

    private fun generateRandom(): String {
        val bytes = ByteArray(16)
        java.security.SecureRandom().nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
    }
}
