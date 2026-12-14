import type { NextRequest } from "next/server";
import { AppError } from "../errors";
import { checkRateLimit } from "../rate-limit";

export function enforceIpRateLimit(
  request: NextRequest,
  limit: number,
  windowSeconds = 60,
): void {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  const result = checkRateLimit({ namespace: "request", identifier: ip, limit, windowSeconds });
  if (!result.allowed) {
    const response = Response.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: `Too many requests. Try again in ${result.retryAfterSeconds} seconds.`,
        },
      },
      { status: 429, headers: { "retry-after": String(result.retryAfterSeconds) } },
    );
    throw AppError.rateLimited(response.statusText, result.retryAfterSeconds);
  }
}

export function rateLimitHeaders(result: { limit: number; remaining: number; retryAfterSeconds: number }) {
  return {
    "x-ratelimit-limit": String(result.limit),
    "x-ratelimit-remaining": String(result.remaining),
    ...(result.retryAfterSeconds > 0 ? { "retry-after": String(result.retryAfterSeconds) } : {}),
  };
}
