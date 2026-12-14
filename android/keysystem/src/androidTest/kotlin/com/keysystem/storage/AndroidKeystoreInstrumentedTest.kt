package com.keysystem.storage

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.keysystem.crypto.RequestSigner
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

/** Instrumented test: the Keystore key must sign and the public half must verify. */
@RunWith(AndroidJUnit4::class)
class AndroidKeystoreInstrumentedTest {

    @Test
    fun keystoreKeySignsAndPublicHalfVerifies() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val keystore = AndroidKeystoreKeyStore(context)
        val canonical = RequestSigner.canonicalChallenge("instrumented-challenge").toByteArray(Charsets.US_ASCII)
        val signature = keystore.sign(canonical)
        assertEquals(64, signature.size)

        val jwk = keystore.publicKeyJwk()
        val publicKey = KeyFactory.getInstance("EC").generatePublic(
            X509EncodedKeySpec(keystore.keyPair().public.encoded),
        )
        val verifier = Signature.getInstance("SHA256withECDSA")
        verifier.initVerify(publicKey)
        verifier.update(canonical)
        assertArrayEquals(signature, RequestSigner.derToP1363(verifier.sign()))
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
