package com.keysystem.sample

import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.keysystem.KeySystem
import kotlin.concurrent.thread

/**
 * Minimal integration example: initialize the SDK, generate a key, and verify
 * it. The plaintext key is displayed once; production code should store it in
 * a secure, user-controlled location rather than in logs.
 */
class MainActivity : AppCompatActivity() {

    private var keySystem: KeySystem? = null
    private var pendingKey: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        val baseUrl = findViewById<EditText>(R.id.base_url)
        val keyView = findViewById<TextView>(R.id.key)
        val resultView = findViewById<TextView>(R.id.result)

        findViewById<Button>(R.id.generate).setOnClickListener {
            val url = baseUrl.text.toString().trim()
            if (url.isBlank()) return@setOnClickListener
            keySystem = KeySystem.initialize(this, KeySystem.Config(baseUrl = url))
            thread(name = "keysystem-demo") {
                try {
                    val generated = keySystem!!.generateKey()
                    pendingKey = generated.key
                    runOnUiThread {
                        keyView.text = generated.key
                        resultView.text = "Generated ${generated.keyId} (${generated.status})"
                    }
                } catch (error: Exception) {
                    runOnUiThread { resultView.text = error.message ?: "Generation failed" }
                }
            }
        }

        findViewById<Button>(R.id.verify).setOnClickListener {
            val key = pendingKey ?: keyView.text.toString()
            thread(name = "keysystem-demo") {
                try {
                    val outcome = keySystem!!.verifyKey(key)
                    runOnUiThread {
                        resultView.text = if (outcome.valid) {
                            "Valid until ${outcome.expiresAt}"
                        } else {
                            "Invalid: ${outcome.reason}"
                        }
                    }
                } catch (error: Exception) {
                    runOnUiThread { resultView.text = error.message ?: "Verification failed" }
                }
            }
        }
    }
}
