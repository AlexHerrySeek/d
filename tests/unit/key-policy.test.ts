import { describe, expect, it } from "vitest";
import type { Key } from "@/types/database";
import { effectiveKeyStatus, isKeyUsable, keyRemainingMs, resolveActivationKey } from "@/lib/key-policy";

const now = Date.parse("2026-12-14T12:00:00.000Z");

const asKey = (status: Key["status"], expiresAt: string | null): Key =>
  ({ status, expires_at: expiresAt, revoked_at: null }) as unknown as Key;

describe("key policy", () => {
  it("treats revoked keys as revoked regardless of expiry", () => {
    expect(effectiveKeyStatus({ status: "active", expires_at: null, revoked_at: new Date(now).toISOString() }, now)).toBe("revoked");
  });

  it("expires keys at or after the expiry timestamp", () => {
    const key = { status: "active" as const, expires_at: new Date(now).toISOString(), revoked_at: null };
    expect(effectiveKeyStatus(key, now)).toBe("expired");
    expect(effectiveKeyStatus(key, now - 1000)).toBe("active");
  });

  it("reports remaining time without going negative", () => {
    expect(keyRemainingMs({ expires_at: new Date(now + 5000).toISOString() }, now)).toBe(5000);
    expect(keyRemainingMs({ expires_at: new Date(now - 5000).toISOString() }, now)).toBe(0);
    expect(keyRemainingMs({ expires_at: null }, now)).toBe(0);
  });

  it("decides whether an existing key can be reused or must be replaced", () => {
    const active = asKey("active", new Date(now + 1000).toISOString());
    const pending = asKey("pending", null);
    const expired = asKey("active", new Date(now - 1000).toISOString());
    expect(resolveActivationKey(null, new Date(now)).action).toBe("generate");
    expect(resolveActivationKey(active, new Date(now)).action).toBe("reuse");
    expect(resolveActivationKey(pending, new Date(now)).action).toBe("activate");
    expect(resolveActivationKey(expired, new Date(now)).action).toBe("generate");
  });

  it("detects usability", () => {
    expect(isKeyUsable({ status: "active", expires_at: new Date(now + 1000).toISOString(), revoked_at: null }, now)).toBe(true);
    expect(isKeyUsable({ status: "pending", expires_at: null, revoked_at: null }, now)).toBe(false);
  });
});
