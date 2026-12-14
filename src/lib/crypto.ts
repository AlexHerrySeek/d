import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type GeneratedKeyFormat = {
  length: number;
  groupSize: number;
  separator: string;
  prefix: string;
  suffix: string;
  uppercase: boolean;
};

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sha256Buffer(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export function hmacSha256Hex(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function normalizeGeneratedKeyFormat(input: Partial<GeneratedKeyFormat> = {}): GeneratedKeyFormat {
  const length = Math.max(8, Math.min(64, Math.floor(input.length ?? 16)));
  const groupSize = Math.max(1, Math.min(12, Math.floor(input.groupSize ?? 4)));
  const separator = (input.separator ?? "-").slice(0, 8);
  const prefix = (input.prefix ?? "").slice(0, 12);
  const suffix = (input.suffix ?? "").slice(0, 12);
  return {
    length,
    groupSize,
    separator,
    prefix,
    suffix,
    uppercase: input.uppercase ?? true,
  };
}

/**
 * Generates a key using a rejection-sampling loop so the alphabet is not
 * skewed by modulo bias. The result is formatted into readable groups.
 */
export function generateKey(format: Partial<GeneratedKeyFormat> = {}): string {
  const normalized = normalizeGeneratedKeyFormat(format);
  const chars: string[] = [];
  const maxByte = Math.floor(256 / KEY_ALPHABET.length) * KEY_ALPHABET.length;
  while (chars.length < normalized.length) {
    const bytes = randomBytes(64);
    for (const byte of bytes) {
      if (byte >= maxByte) continue;
      const character = KEY_ALPHABET[byte % KEY_ALPHABET.length];
      if (!character) continue;
      chars.push(character);
      if (chars.length === normalized.length) break;
    }
  }
  const raw = chars.join("");
  const transformed = normalized.uppercase ? raw.toUpperCase() : raw.toLowerCase();
  const groups: string[] = [];
  for (let index = 0; index < transformed.length; index += normalized.groupSize) {
    groups.push(transformed.slice(index, index + normalized.groupSize));
  }
  return `${normalized.prefix}${groups.join(normalized.separator)}${normalized.suffix}`;
}

export function formatKeyForDisplay(key: string): string {
  return key.toUpperCase();
}

export function encryptSecret(plaintext: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptSecret(payload: string, key: Buffer): string {
  const [version, ivPart, tagPart, ciphertextPart] = payload.split(".");
  if (version !== "v1" || !ivPart || !tagPart || !ciphertextPart) {
    throw new Error("Stored secret payload is invalid.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivPart, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function hashSecret(value: string): string {
  return sha256Hex(value);
}

export function generateDeviceUuid(): string {
  return randomUUID();
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
