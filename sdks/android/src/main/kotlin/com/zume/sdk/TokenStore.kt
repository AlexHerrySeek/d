package com.zume.sdk

/**
 * Persistence hook for device tokens. The SDK never stores the token in a
 * plaintext shared preference by default; production apps should back this
 * with EncryptedSharedPreferences or the platform keystore.
 */
interface TokenStore {
    fun read(): String?
    fun write(token: String?)
    fun clear()
}

class InMemoryTokenStore : TokenStore {
    @Volatile
    private var token: String? = null

    override fun read(): String? = token

    override fun write(value: String?) {
        token = value
    }

    override fun clear() {
        token = null
    }
}
