package com.keysystem.storage

import android.content.Context
import android.content.SharedPreferences
import android.provider.Settings
import java.util.UUID

/**
 * Stable, non-restricted device identifier.
 *
 * The HWID is derived from `Settings.Secure.ANDROID_ID` (the SSAID), which is
 * scoped to the app signing key and is not one of the identifiers Android
 * forbids exposing (IMEI, serial number, MAC address, and other hardware
 * identifiers). It is persisted in SharedPreferences so that a process restart
 * does not produce a new identity.
 *
 * Reinstall handling: ANDROID_ID is reset on uninstall/factory reset, so a
 * reinstalled app legitimately presents a new HWID and registers as a new
 * device. Within one installation the identifier is stable; server-side
 * credential rotation handles the separate case of a restored app state.
 */
object DeviceIdentity {

    private const val PREFS_NAME = "keysystem_device_identity"
    private const val STORED_HWID = "hwid"

    fun hardwareId(context: Context): String {
        val preferences = preferences(context)
        val stored = preferences.getString(STORED_HWID, null)
        if (!stored.isNullOrBlank()) return stored

        val androidId = Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
        val derived = if (!androidId.isNullOrBlank()) {
            "android-${androidId.lowercase()}"
        } else {
            // Extremely rare fallback (e.g. emulators without an SSAID). A
            // random persistent value keeps the identity stable within the
            // installation without inventing hardware data.
            "device-${UUID.randomUUID()}"
        }
        preferences.edit().putString(STORED_HWID, derived).apply()
        return derived
    }

    private fun preferences(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
}
