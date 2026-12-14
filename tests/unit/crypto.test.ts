import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  generateKey,
  generateDeviceUuid,
  hashSecret,
  isUuid,
  randomToken,
  sha256Hex,
} from "@/lib/crypto";

const KEY = Buffer.alloc(32, 7);

describe("key crypto", () => {
  it("round-trips AES-256-GCM envelopes", () => {
    const plaintext = "ZUME-4F7K-9QX2";
    const envelope = encryptSecret(plaintext, KEY);
    expect(envelope.startsWith("v1.")).toBe(true);
    expect(envelope.split(".")).toHaveLength(4);
    expect(decryptSecret(envelope, KEY)).toBe(plaintext);
  });

  it("rejects tampered ciphertext", () => {
    const envelope = encryptSecret("secret", KEY);
    const [version, iv, tag, ciphertext] = envelope.split(".");
    const tamperedBytes = Array.from(Buffer.from(ciphertext!, "base64url")).map((b) => (b ^ 1) & 0xff);
    const tampered = `${version}.${iv}.${tag}.${Buffer.from(tamperedBytes).toString("base64url")}`;
    expect(() => decryptSecret(tampered, KEY)).toThrow();
  });

  it("rejects envelopes encrypted with another key", () => {
    const envelope = encryptSecret("secret", KEY);
    expect(() => decryptSecret(envelope, Buffer.alloc(32, 8))).toThrow();
  });

  it("generates keys from the expected alphabet and grouping", () => {
    const key = generateKey({ length: 16, groupSize: 4, separator: "-", prefix: "ZUME-" });
    expect(key).toMatch(/^ZUME-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(key).not.toMatch(/[IO01]/);
  });

  it("hashes secrets deterministically", () => {
    expect(hashSecret("abc")).toBe(sha256Hex("abc"));
    expect(hashSecret("abc")).toHaveLength(64);
  });

  it("recognises UUIDs only", () => {
    expect(isUuid("f1c2a3b4-1234-4abc-9def-0123456789ab")).toBe(true);
    expect(isUuid("f1c2a3b4-1234-4abc-9def")).toBe(false);
    expect(isUuid("not-a-uuid")).toBe(false);
  });

  it("generates dashed UUIDs for device identifiers", () => {
    expect(generateDeviceUuid()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("generates opaque random tokens", () => {
    expect(randomToken(16)).toHaveLength(22);
    expect(randomToken(16)).not.toBe(randomToken(16));
  });

  it("fails closed on malformed envelopes", () => {
    expect(() => decryptSecret("v1.invalid", KEY)).toThrow(/invalid/i);
    expect(() => decryptSecret("v2.abc.def.ghi", KEY)).toThrow(/invalid/i);
  });
});

describe("aes-gcm tamper detection", () => {
  it("throws when the auth tag is modified", () => {
    const envelope = encryptSecret("payload", KEY);
    const [version, iv, tag, ciphertext] = envelope.split(".");
    const tagBuffer = Buffer.from(tag!, "base64url");
    tagBuffer[0] = tagBuffer[0]! ^ 0xff;
    const tampered = `${version}.${iv}.${tagBuffer.toString("base64url")}.${ciphertext}`;
    expect(() => decryptSecret(tampered, KEY)).toThrow();
  });
});
