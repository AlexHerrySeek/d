// base64url helpers matching the server's wire encoding (RFC 4648 section 5).

export function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlToBytes(value) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("invalid base64url value");
  }
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("invalid base64url alphabet");
  }
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const remainder = padded.length % 4;
  if (remainder === 1) {
    throw new Error("invalid base64url length");
  }
  const binary = atob(padded + "=".repeat((4 - remainder) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function utf8ToBytes(value) {
  return new TextEncoder().encode(value);
}

export function bytesToUtf8(bytes) {
  return new TextDecoder().decode(bytes);
}

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  let hex = "";
  for (const byte of new Uint8Array(digest)) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}
