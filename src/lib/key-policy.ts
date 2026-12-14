import type { Key, KeyStatus } from "../types/database";

export function effectiveKeyStatus(key: Pick<Key, "status" | "expires_at" | "revoked_at">, now = Date.now()): KeyStatus {
  if (key.status === "revoked" || key.revoked_at) return "revoked";
  if (key.expires_at && new Date(key.expires_at).getTime() <= now) return "expired";
  if (key.status === "active") return "active";
  return key.status;
}

export function isKeyUsable(key: Pick<Key, "status" | "expires_at" | "revoked_at">, now = Date.now()) {
  return effectiveKeyStatus(key, now) === "active";
}

export function keyRemainingMs(key: Pick<Key, "expires_at">, now = Date.now()) {
  if (!key.expires_at) return 0;
  return Math.max(0, new Date(key.expires_at).getTime() - now);
}

export function resolveActivationKey(
  existing: Key | null,
  now = new Date(),
): { action: "reuse" | "activate" | "generate"; key?: Key } {
  if (!existing) return { action: "generate" };
  const status = effectiveKeyStatus(existing, now.getTime());
  if (status === "active") return { action: "reuse", key: existing };
  if (status === "pending") return { action: "activate", key: existing };
  return { action: "generate" };
}

export function keyStatusLabel(status: KeyStatus): string {
  switch (status) {
    case "active":
      return "Active";
    case "pending":
      return "Pending";
    case "expired":
      return "Expired";
    case "revoked":
      return "Revoked";
  }
}
