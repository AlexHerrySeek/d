package com.keysystem.network

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/** Minimal HTTP result type used by the API client. */
data class HttpResponse(val status: Int, val body: String)

/** Transport abstraction so tests can substitute a fake server. */
fun interface HttpTransport {
    fun execute(method: String, url: String, headers: Map<String, String>, body: String?): HttpResponse
}

/** OkHttp-backed transport with conservative timeouts. */
class OkHttpTransport(
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, java.util.concurrent.TimeUnit.SECONDS)
        .readTimeout(30, java.util.concurrent.TimeUnit.SECONDS)
        .writeTimeout(30, java.util.concurrent.TimeUnit.SECONDS)
        .callTimeout(60, java.util.concurrent.TimeUnit.SECONDS)
        .build(),
) : HttpTransport {

    override fun execute(method: String, url: String, headers: Map<String, String>, body: String?): HttpResponse {
        val builder = Request.Builder().url(url).method(method, body?.let { it.toRequestBody(JSON) })
        headers.forEach { (name, value) -> builder.header(name, value) }
        client.newCall(builder.build()).execute().use { response ->
            return HttpResponse(response.code, response.body?.string().orEmpty())
        }
    }

    private companion object {
        val JSON = "application/json; charset=utf-8".toMediaType()
    }
}
