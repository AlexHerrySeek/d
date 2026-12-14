package com.keysystem.storage

import android.content.Context
import com.keysystem.KeySystemException
import android.security.keystore.ECGenParameterSpec
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import com.keysystem.crypto.RequestSigner
import org.json.JSONObject
import java.security.KeyPair
import java.security.KeyStore
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.Signature
import java.security.interfaces.ECPublicKey
import android.util.Base64
import java.math.BigInteger

/**
 * Device-bound signing key held in the Android Keystore.
 *
 * The key is generated inside the keystore, never exported, and marked for
 * signing only. Non-exportability is what makes the SDK credential useful even
 * if the app's private storage is copied: an attacker obtains ciphertext, not
 * the private key.
 */
class AndroidKeystoreKeyStore(private val context: Context) {

    private val appContext = context.applicationContext

    /** Stable alias shared by every KeySystem instance in this app. */
    fun alias(): String = ALIAS

    /**
     * Return the Keystore key pair, creating it on first use.
     *
     * Android 11+ can restrict key generation while a screen lock is not set;
     * that restriction is intentionally not requested so keys remain usable
     * for headless flows.
     */
    fun keyPair(): KeyPair {
        val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE)
        val store = keyStore()
        val existingPrivate = store.getKey(ALIAS, null) as? PrivateKey
        if (existingPrivate != null) {
            val certificate = store.getCertificate(ALIAS)
                ?: throw KeySystemException("KEYSTORE_ERROR", "Android Keystore entry has no certificate")
            return KeyPair(certificate.publicKey, existingPrivate)
        }
        val spec = KeyGenParameterSpec.Builder(
            ALIAS,
            KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY,
        )
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(false)
            .build()
        generator.initialize(spec)
        return generator.generateKeyPair()
    }

    fun privateKey(): PrivateKey = keyPair().private

    /** Sign [data] and return the raw 64-byte IEEE P-1363 signature. */
    fun sign(data: ByteArray): ByteArray {
        val signature = Signature.getInstance("SHA256withECDSA", ANDROID_KEYSTORE)
        signature.initSign(privateKey())
        signature.update(data)
        return RequestSigner.derToP1363(signature.sign())
    }

    /** Public JWK suitable for `POST /api/device/register` (`public_key`). */
    fun publicKeyJwk(): JSONObject {
        val publicKey = keyPair().public as ECPublicKey
        return JSONObject().apply {
            put("kty", "EC")
            put("crv", "P-256")
            put("x", base64Url(unsignedFixedWidth(publicKey.w.affineX)))
            put("y", base64Url(unsignedFixedWidth(publicKey.w.affineY)))
            put("alg", "ES256")
            put("use", "sig")
        }
    }

    private fun keyStore() = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }

    /** JWK coordinates are unsigned big-endian integers of exactly 32 bytes. */
    private fun unsignedFixedWidth(value: BigInteger): ByteArray {
        val raw = value.toByteArray()
        val unsigned = if (raw.size > 32) raw.copyOfRange(1, raw.size) else raw
        return ByteArray(32 - unsigned.size) + unsigned
    }

    private fun base64Url(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

    private companion object {
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val ALIAS = "keysystem.device.signing.key.v1"
    }
}
