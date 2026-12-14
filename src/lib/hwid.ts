import { createHash, createHmac } from "node:crypto";
import { getHwidPepper } from "./config";

export type DevicePlatform = "android" | "ios" | "web";

export function normalizeHwid(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, 512);
}

export function hashHwid(raw: string): string {
  const normalized = normalizeHwid(raw);
  const pepper = getHwidPepper();
  return createHmac("sha256", pepper).update(normalized).digest("hex");
}

export function hashDeviceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function detectPlatform(userAgent?: string, explicit?: string): DevicePlatform {
  if (explicit === "android" || explicit === "ios" || explicit === "web") return explicit;
  const ua = userAgent ?? "";
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua) || /Macintosh/i.test(ua) && /Mobile/i.test(ua)) return "ios";
  return "web";
}

export function platformLabel(platform: DevicePlatform): string {
  switch (platform) {
    case "android":
      return "Android";
    case "ios":
      return "iOS";
    default:
      return "WebView / Web";
  }
}
