package com.zume.sdk

/** Raised when the ZUME API returns an error envelope or cannot be reached. */
class ZumeException(
    val statusCode: Int,
    val code: String,
    message: String,
    val details: Map<String, Any?>? = null,
) : Exception(message) {

    companion object {
        fun fromEnvelope(statusCode: Int, envelope: Map<String, Any?>): ZumeException {
            val error = envelope["error"] as? Map<*, *> ?: emptyMap<*, *>()
            val code = (error["code"] as? String) ?: "HTTP_${statusCode}"
            val message = (error["message"] as? String) ?: "ZUME request failed."
            val details = (error["details"] as? Map<*, *>)?.entries?.associate {
                (it.key as? String ?: "detail") to (it.value as Any?)
            }
            return ZumeException(statusCode, code, message, details)
        }
    }
}
