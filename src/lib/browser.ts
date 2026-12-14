export type BrowserPlatform = "android" | "ios" | "web";

export function createClientId(): string {
  const cryptoObject = globalThis.crypto as Crypto | undefined;
  if (cryptoObject && typeof cryptoObject.randomUUID === "function") {
    return cryptoObject.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoObject && typeof cryptoObject.getRandomValues === "function") {
    cryptoObject.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function detectBrowserPlatform(): BrowserPlatform {
  if (typeof navigator === "undefined") return "web";
  const userAgent = navigator.userAgent;
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && /Mobile/i.test(userAgent))) return "ios";
  return "web";
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getOrCreateClientDeviceId(): string {
  const store = storage();
  const existing = store?.getItem("zume_device_id");
  if (existing) return existing;
  const created = createClientId();
  store?.setItem("zume_device_id", created);
  return created;
}

/**
 * A stable synthetic identifier for browser-only demos. Native SDKs must pass a
 * platform-provided HWID instead. This is not claimed to be a hardware serial.
 */
export function getOrCreateClientHwid(): string {
  const store = storage();
  const existing = store?.getItem("zume_hwid");
  if (existing) return existing;
  const created = `web-${createClientId()}`;
  store?.setItem("zume_hwid", created);
  return created;
}

export function getStoredDeviceId(): string | null {
  return storage()?.getItem("zume_device_id") ?? null;
}

export function getStoredHwid(): string | null {
  return storage()?.getItem("zume_hwid") ?? null;
}
