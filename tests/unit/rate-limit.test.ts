import { afterEach, describe, expect, it } from "vitest";
import { checkRateLimit, clientIpRateLimit } from "@/lib/rate-limit";

afterEach(() => {
  // Buckets are module-scoped; unique namespaces keep tests isolated.
});

describe("sliding-window rate limiter", () => {
  it("allows requests up to the limit and rejects the next one", () => {
    const key = `unit-${Date.now()}`;
    const first = checkRateLimit({ namespace: key, identifier: "a", limit: 2, windowSeconds: 60 });
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);
    const second = checkRateLimit({ namespace: key, identifier: "a", limit: 2, windowSeconds: 60 });
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);
    const third = checkRateLimit({ namespace: key, identifier: "a", limit: 2, windowSeconds: 60 });
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("isolates identifiers and namespaces", () => {
    const key = `unit-${Date.now()}-isolation`;
    expect(checkRateLimit({ namespace: key, identifier: "a", limit: 1, windowSeconds: 60 }).allowed).toBe(true);
    expect(checkRateLimit({ namespace: key, identifier: "b", limit: 1, windowSeconds: 60 }).allowed).toBe(true);
    expect(checkRateLimit({ namespace: `${key}-other`, identifier: "a", limit: 1, windowSeconds: 60 }).allowed).toBe(true);
  });

  it("returns retry-after of one second at minimum", () => {
    const key = `unit-${Date.now()}-retry`;
    checkRateLimit({ namespace: key, identifier: "a", limit: 1, windowSeconds: 60 });
    const blocked = checkRateLimit({ namespace: key, identifier: "a", limit: 1, windowSeconds: 60 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("exposes the IP helper", () => {
    const result = clientIpRateLimit(`ip-test-${Date.now()}`, 1, 60);
    expect(result.allowed).toBe(true);
  });
});
