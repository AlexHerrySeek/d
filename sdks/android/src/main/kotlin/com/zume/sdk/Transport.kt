package com.zume.sdk

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Minimal HTTP transport. Uses the JDK client so no third-party networking
 * dependency is required. All methods are safe to call from coroutines.
 */
class ZumeTransport(
    private val baseUrl: String,
    private val httpClient: HttpClient = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(15))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build(),
) {

    suspend fun request(
        method: String,
        path: String,
        token: String? = null,
        body: Map<String, Any?>? = null,
        idempotencyKey: String? = null,
    ): HttpResponse<String> = withContext(Dispatchers.IO) {
        val target = URI.create(ensureLeadingSlash(path).let { if (it.startsWith("http")) it else "$baseUrl$it" })
        val publisher = HttpRequest.BodyPublishers.ofString(
            body?.let { map ->
                buildString {
                    append('{')
                    map.entries.forEachIndexed { index, (key, value) ->
                        if (index > 0) append(',')
                        append('"').append(jsonEscape(key)).append("\":")
                        append(jsonValue(value))
                    }
                    append('}')
                }
            } ?: "",
        )
        val builder = HttpRequest.newBuilder(target)
            .timeout(Duration.ofSeconds(30))
            .header("Accept", "application/json")
            .header("User-Agent", "zume-sdk-android/1.0")
            .method(method, publisher)
        if (token != null) builder.header("Authorization", "Bearer $token")
        if (idempotencyKey != null) builder.header("Idempotency-Key", idempotencyKey)

        httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }

    private fun ensureLeadingSlash(path: String): String = if (path.startsWith("/")) path else "/$path"

    private fun jsonEscape(value: String): String = buildString {
        value.forEach { ch ->
            when (ch) {
                '"' -> append("\\\"")
                '\\' -> append("\\\\")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> append(ch)
            }
        }
    }

    private fun jsonValue(value: Any?): String = when (value) {
        null -> "null"
        is String -> "\"$jsonEscape(value)\""
        is Number, is Boolean -> value.toString()
        is Map<*, *> -> value.entries.joinToString(",", "{", "}") { (k, v) ->
            "\"${jsonEscape(k as String)}\":${jsonValue(v)}"
        }
        is List<*> -> value.joinToString(",", "[", "]") { jsonValue(it) }
        else -> "\"$jsonEscape(value.toString())\""
    }
}
