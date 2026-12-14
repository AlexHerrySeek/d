export type ErrorCode =
  | "CONFIG_ERROR"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;
  readonly expose: boolean;
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
    expose = true,
    headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = expose;
    this.headers = headers;
  }

  static config(message = "Server configuration is incomplete."): AppError {
    return new AppError(503, "CONFIG_ERROR", message, undefined, true);
  }

  static validation(message: string, details?: Record<string, unknown>): AppError {
    return new AppError(400, "VALIDATION_ERROR", message, details);
  }

  static unauthorized(message = "Authentication is required."): AppError {
    return new AppError(401, "UNAUTHORIZED", message);
  }

  static forbidden(message = "You do not have permission to perform this action."): AppError {
    return new AppError(403, "FORBIDDEN", message);
  }

  static notFound(message = "The requested resource was not found."): AppError {
    return new AppError(404, "NOT_FOUND", message);
  }

  static conflict(message: string, details?: Record<string, unknown>): AppError {
    return new AppError(409, "CONFLICT", message, details);
  }

  static rateLimited(message = "Too many requests. Please slow down.", retryAfterSeconds?: number): AppError {
    return new AppError(
      429,
      "RATE_LIMITED",
      message,
      undefined,
      true,
      retryAfterSeconds ? { "retry-after": String(retryAfterSeconds) } : undefined,
    );
  }

  static payloadTooLarge(message = "Request payload is too large."): AppError {
    return new AppError(413, "PAYLOAD_TOO_LARGE", message);
  }

  static internal(message = "An unexpected server error occurred.", _cause?: unknown): AppError {
    return new AppError(500, "INTERNAL_ERROR", message, undefined, false);
  }
}

export function toErrorResponse(error: unknown, requestId?: string) {
  if (error instanceof AppError) {
    return {
      status: error.status,
      headers: error.headers,
      body: {
        error: {
          code: error.code,
          message: error.expose ? error.message : "An unexpected server error occurred.",
          ...(error.details ? { details: error.details } : {}),
          ...(requestId ? { requestId } : {}),
        },
      },
    };
  }

  if (error instanceof Error && error.message.includes("configuration")) {
    return {
      status: 503,
      body: {
        error: {
          code: "CONFIG_ERROR",
          message: "Server configuration is incomplete. Check the environment variables documented in .env.example.",
          ...(requestId ? { requestId } : {}),
        },
      },
    };
  }

  console.error("[unhandled error]", error);
  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
        ...(requestId ? { requestId } : {}),
      },
    },
  };
}
