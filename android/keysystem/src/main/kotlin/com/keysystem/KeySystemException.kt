package com.keysystem

/** A typed failure raised by the library. */
class KeySystemException(
    val code: String,
    message: String,
    val httpStatus: Int? = null,
) : Exception(message)
