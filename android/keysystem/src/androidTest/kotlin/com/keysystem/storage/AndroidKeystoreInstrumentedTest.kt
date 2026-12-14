package com.keysystem.storage

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.keysystem.crypto.RequestSigner
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.security.Signature

/** Instrumented test: the Keystore key must sign and the public half must verify. */
@RunWith(AndroidJUnit4::class)
class AndroidKeystoreInstrumentedTest {

    @Test
    fun keystoreKeySignsAndPublicHalfVerifies() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val keystore = AndroidKeystoreKeyStore(context)
        val canonical = RequestSigner.canonicalChallenge("instrumented-challenge").toByteArray(Charsets.US_ASCII)

        // The helper returns the raw 64-byte P-1363 form expected on the wire.
        assertEquals(64, keystore.sign(canonical).size)

        // Signing with the private half and verifying with the public half proves
        // the pair is coherent; ECDSA is randomized, so signatures are never
        // compared byte for byte.
        val keyPair = keystore.keyPair()
        val signer = Signature.getInstance("SHA256withECDSA")
        signer.initSign(keyPair.private)
        signer.update(canonical)
        val der = signer.sign()

        val verifier = Signature.getInstance("SHA256withECDSA")
        verifier.initVerify(keyPair.public)
        verifier.update(canonical)
        assertTrue(verifier.verify(der))
    }

    @Test
    fun publicJwkHasP256Coordinates() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val jwk = AndroidKeystoreKeyStore(context).publicKeyJwk()
        assertEquals("EC", jwk.getString("kty"))
        assertEquals("P-256", jwk.getString("crv"))
        assertEquals(43, jwk.getString("x").length)
        assertEquals(43, jwk.getString("y").length)
    }
}
