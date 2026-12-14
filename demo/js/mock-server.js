// In-memory replica of the reference API's key rules.
//
// This module exists so the browser demo can exercise the exact client-side
// flow (registration, challenge, signed requests, key lifecycle) without a
// backend.  It intentionally mirrors the server's decisions: expiry is
// computed from the server clock, a device may hold at most one active key,
// and request nonces are single-use.  It is NOT a security boundary and must
// never be used to protect real keys.

import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, utf8ToBytes } from "./b64url.js";
import { canonicalChallenge, canonicalRequest, randomId } from "./canonical.js";
import { formatKey, generateKey, normalizeKey } from "./crockford.js";

const KEY_CHAR_COUNT = 16;
const PEPPER = "demo-only-pepper-not-a-secret";
// The production API allows 300 seconds of skew. The demo widens this to two
// hours so the "advance the server clock" control can demonstrate expiry
// without every following request being rejected as replayed/stale.
const REQUEST_CLOCK_SKEW_MS = 2 * 3_600_000;
const CHALLENGE_TTL_MS = 60_000;
const NONCE_TTL_MS = 300_000;
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function now(server) {
  return server.clock.now();
}

function iso(server, timestamp) {
  return new Date(timestamp).toISOString();
}

function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", utf8ToBytes(text));
  return hex(new Uint8Array(digest));
}

async function keyHash(normalized) {
  return sha256(`keysystem-key-v1\u0000${normalized}\u0000${PEPPER}`);
}

function tokenHash(token) {
  return sha256(token);
}

function problem(status, code, detail) {
  return {
    status,
    body: {
      type: `https://keysystem.local/errors/${code.toLowerCase()}`,
      title: detail,
      status,
      code,
      detail,
    },
  };
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

function randomChallenge() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export class MockServer {
  constructor() {
    this.offsetMs = 0;
    this.clock = { now: () => Date.now() + this.offsetMs };
    this.devices = new Map();
    this.keys = [];
    this.challenges = [];
    this.nonces = new Map();
    this.audit = [];
  }

  // --- transport -------------------------------------------------------

  async handle({ method, path, query = "", body = "", headers = {} }) {
    const timestamp = Number(headers["X-Key-System-Timestamp"] ?? headers["x-key-system-timestamp"]);
    const nonce = headers["X-Key-System-Nonce"] ?? headers["x-key-system-nonce"];
    const signature = headers["X-Key-System-Signature"] ?? headers["x-key-system-signature"];
    const deviceId = headers["X-Demo-Device-Id"] ?? headers["x-demo-device-id"];
    const token = headers["X-Demo-Device-Token"] ?? headers["x-demo-device-token"];
    const unauthenticated = ["/api/device/register", "/api/device/challenge", "/api/device/verify"].includes(path);

    if (unauthenticated) {
      const payload = body ? safeJson(body) : {};
      switch (`${method} ${path}`) {
        case "POST /api/device/register":
          return this.register(payload);
        case "POST /api/device/challenge":
          return this.challenge(payload);
        case "POST /api/device/verify":
          return this.verifyChallenge(payload);
        default:
          return problem(404, "NOT_FOUND", "Endpoint not found");
      }
    }
    if (!deviceId || !token) {
      return problem(401, "UNAUTHORIZED", "Device identity header missing");
    }
    if (!Number.isFinite(timestamp) || !nonce || !signature) {
      return problem(400, "INVALID_SIGNATURE", "Missing request signature headers");
    }
    if (Math.abs(now(this) - timestamp) > REQUEST_CLOCK_SKEW_MS) {
      return problem(400, "INVALID_SIGNATURE", "Request timestamp is outside the allowed window");
    }

    const device = this.findDevice(deviceId);
    if (!device) {
      return problem(401, "TOKEN_INVALID", "Device is not registered");
    }
    if (device.revokedAt) {
      return problem(403, "DEVICE_REVOKED", "Device has been revoked");
    }
    if (device.tokenHash !== await tokenHash(token) || device.tokenExpiresAt <= now(this)) {
      return problem(401, "TOKEN_INVALID", "Device token is invalid or expired");
    }
    if (this.nonces.get(deviceId)?.has(nonce)) {
      return problem(409, "REPLAY_DETECTED", "Request nonce has already been used");
    }
    this.nonces.set(deviceId, this.nonces.get(deviceId) ?? new Set());
    this.nonces.get(deviceId).add(nonce);

    const canonical = await canonicalRequest({ method, path, query, body, timestampMs: timestamp, nonce });
    let valid = false;
    try {
      const key = await crypto.subtle.importKey(
        "jwk",
        device.publicJwk,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"],
      );
      valid = await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        key,
        base64UrlToBytes(signature),
        utf8ToBytes(canonical),
      );
    } catch {
      valid = false;
    }
    if (!valid) {
      return problem(400, "INVALID_SIGNATURE", "Request signature is invalid");
    }
    this.audit.push({ at: iso(this, now(this)), method, path, deviceId });

    const payload = body ? safeJson(body) : {};
    payload.device_id = device.id;
    switch (`${method} ${path}`) {
      case "POST /api/device/register":
        return this.register(payload);
      case "POST /api/device/challenge":
        return this.challenge(payload);
      case "POST /api/device/verify":
        return this.verifyChallenge(payload);
      case "POST /api/key/generate":
        return this.generate(payload);
      case "POST /api/key/activate":
        return this.activate(payload);
      case "POST /api/key/verify":
        return this.verifyKey(payload);
      case "POST /api/key/refresh":
        return this.refresh(payload);
      case "POST /api/key/revoke":
        return this.revoke(payload);
      case "GET /api/key/status":
        return this.status(payload, query);
      default:
        return problem(404, "NOT_FOUND", "Endpoint not found");
    }
  }

  findDevice(identifier) {
    const direct = this.devices.get(identifier);
    if (direct) return direct;
    for (const device of this.devices.values()) {
      if (device.id === identifier) return device;
    }
    return null;
  }

  // --- device endpoints ------------------------------------------------

  register(payload) {
    const hwid = payload.hwid;
    const existing = this.devices.get(hwid);
    if (existing) {
      existing.lastSeenAt = now(this);
      return {
        status: 200,
        body: {
          device_id: existing.id,
          credential_id: existing.credentialId,
          app_id: existing.appId,
          platform: existing.platform,
          status: "active",
        },
      };
    }
    const device = {
      id: randomId(),
      hwid,
      publicJwk: payload.public_key,
      appId: payload.app_id ?? "00000000-0000-0000-0000-000000000001",
      platform: payload.platform,
      credentialId: randomId(),
      tokenHash: null,
      tokenExpiresAt: 0,
      revokedAt: null,
      createdAt: now(this),
      lastSeenAt: now(this),
    };
    this.devices.set(hwid, device);
    this.audit.push({ at: iso(this, now(this)), event: "device.register", deviceId: device.id });
    return {
      status: 201,
      body: {
        device_id: device.id,
        credential_id: device.credentialId,
        app_id: device.appId,
        platform: device.platform,
        status: "active",
      },
    };
  }

  challenge(payload) {
    const device = this.devices.get(payload.hwid);
    if (!device) {
      return problem(404, "DEVICE_NOT_FOUND", "Device is not registered");
    }
    const challenge = randomChallenge();
    const challengeId = randomId();
    this.challenges.push({
      id: challengeId,
      deviceId: device.id,
      credentialId: device.credentialId,
      challenge,
      expiresAt: now(this) + CHALLENGE_TTL_MS,
      used: false,
    });
    return {
      status: 200,
      body: {
        challenge_id: challengeId,
        challenge,
        expires_at: iso(this, now(this) + CHALLENGE_TTL_MS),
        credential_id: device.credentialId,
        signing_input: `KEYSYSTEM-CHALLENGE-V1\n${challenge}`,
      },
    };
  }

  async verifyChallenge(payload) {
    const device = this.devices.get(payload.hwid);
    if (!device) {
      return problem(404, "DEVICE_NOT_FOUND", "Device is not registered");
    }
    const record = this.challenges.find((entry) => entry.id === payload.challenge_id);
    if (!record || record.used || record.expiresAt <= now(this)) {
      return problem(400, "INVALID_CHALLENGE", "Challenge is unknown, used or expired");
    }
    if (record.challenge !== payload.challenge) {
      return problem(400, "INVALID_CHALLENGE", "Challenge does not match the issued value");
    }
    const key = await crypto.subtle.importKey(
      "jwk",
      device.publicJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      base64UrlToBytes(payload.signature),
      utf8ToBytes(canonicalChallenge(payload.challenge)),
    );
    if (!valid) {
      return problem(400, "INVALID_SIGNATURE", "Challenge signature is invalid");
    }
    record.used = true;
    const token = randomToken();
    device.tokenHash = await tokenHash(token);
    device.tokenExpiresAt = now(this) + TOKEN_TTL_MS;
    this.audit.push({ at: iso(this, now(this)), event: "device.verify", deviceId: device.id });
    return {
      status: 200,
      body: {
        device_id: device.id,
        credential_id: device.credentialId,
        token,
        token_type: "Bearer",
        expires_at: iso(this, device.tokenExpiresAt),
      },
    };
  }

  // --- key endpoints ---------------------------------------------------

  async generate(payload) {
    const device = currentDevice(this, payload);
    if (!device) return problem(404, "DEVICE_NOT_FOUND", "Device is not registered");
    const formatted = generateKey();
    const normalized = normalizeKey(formatted);
    const digest = await keyHash(normalized);
    const existingActive = this.keys.find(
      (entry) => entry.deviceId === device.id && entry.status === "active",
    );
    if (payload.activate && existingActive && !payload.replace) {
      return problem(409, "ACTIVE_KEY_EXISTS", "Device already has an active key");
    }
    if (existingActive && payload.replace) {
      existingActive.status = "revoked";
      existingActive.revokedAt = now(this);
      existingActive.revokedReason = "replaced";
    }
    const key = {
      id: randomId(),
      deviceId: device.id,
      keyHash: digest,
      prefix: normalized.slice(0, 4),
      format: "4x4-crockford",
      status: payload.activate ? "active" : "pending",
      createdAt: now(this),
      activatedAt: payload.activate ? now(this) : null,
      expiresAt: payload.activate ? now(this) + (payload.ttl_hours ?? 24) * 3_600_000 : null,
      revokedAt: null,
      revokedReason: null,
      replacedByKeyId: null,
      verifyCount: 0,
      lastVerifiedAt: null,
    };
    this.keys.push(key);
    this.audit.push({ at: iso(this, now(this)), event: "key.generate", deviceId: device.id, keyId: key.id });
    return {
      status: 201,
      body: {
        key_id: key.id,
        status: key.status,
        key_prefix: key.prefix,
        format: key.format,
        activated_at: key.activatedAt ? iso(this, key.activatedAt) : null,
        expires_at: key.expiresAt ? iso(this, key.expiresAt) : null,
        remaining_seconds: key.expiresAt ? Math.max(0, Math.round((key.expiresAt - now(this)) / 1000)) : null,
        revoked_at: null,
        revoked_reason: null,
        last_verified_at: null,
        verify_count: 0,
        key: formatted,
      },
    };
  }

  async activate(payload) {
    const device = currentDevice(this, payload);
    if (!device) return problem(404, "DEVICE_NOT_FOUND", "Device is not registered");
    const normalized = normalizeKey(payload.key);
    const digest = await keyHash(normalized);
    const key = this.keys.find(
      (entry) => entry.deviceId === device.id && entry.keyHash === digest && entry.status === "pending",
    );
    if (!key) return problem(404, "KEY_NOT_FOUND", "Pending key was not found");
    if (this.keys.some((entry) => entry.deviceId === device.id && entry.status === "active")) {
      return problem(409, "ACTIVE_KEY_EXISTS", "Device already has an active key");
    }
    key.status = "active";
    key.activatedAt = now(this);
    key.expiresAt = key.activatedAt + (payload.ttl_hours ?? 24) * 3_600_000;
    return {
      status: 200,
      body: {
        key_id: key.id,
        status: key.status,
        key_prefix: key.prefix,
        format: key.format,
        activated_at: iso(this, key.activatedAt),
        expires_at: iso(this, key.expiresAt),
        remaining_seconds: Math.max(0, Math.round((key.expiresAt - now(this)) / 1000)),
        revoked_at: null,
        revoked_reason: null,
        last_verified_at: null,
        verify_count: 0,
      },
    };
  }

  async verifyKey(payload) {
    const device = currentDevice(this, payload);
    if (!device) return problem(404, "DEVICE_NOT_FOUND", "Device is not registered");
    const normalized = normalizeKey(payload.key);
    const digest = await keyHash(normalized);
    const key = this.keys.find((entry) => entry.keyHash === digest);
    if (!key) return { status: 200, body: { valid: false, reason: "invalid" } };
    if (key.deviceId !== device.id) {
      return problem(409, "KEY_NOT_BOUND_TO_DEVICE", "Key is not bound to this device");
    }
    if (key.status === "revoked") return { status: 200, body: { valid: false, reason: "revoked" } };
    if (key.status === "pending") return { status: 200, body: { valid: false, reason: "pending" } };
    if (key.expiresAt !== null && key.expiresAt <= now(this)) {
      key.status = "expired";
      return { status: 200, body: { valid: false, reason: "expired" } };
    }
    key.verifyCount += 1;
    key.lastVerifiedAt = now(this);
    return {
      status: 200,
      body: {
        valid: true,
        reason: null,
        key_id: key.id,
        status: key.status,
        expires_at: iso(this, key.expiresAt),
        remaining_seconds: Math.max(0, Math.round((key.expiresAt - now(this)) / 1000)),
        key_prefix: key.prefix,
      },
    };
  }

  async refresh(payload) {
    const device = currentDevice(this, payload);
    if (!device) return problem(404, "DEVICE_NOT_FOUND", "Device is not registered");
    const key = payload.key_id
      ? this.keys.find((entry) => entry.id === payload.key_id && entry.deviceId === device.id)
      : null;
    if (!key && payload.key) {
      const digest = await keyHash(normalizeKey(payload.key));
      const candidate = this.keys.find(
        (entry) => entry.deviceId === device.id && entry.keyHash === digest,
      );
      if (candidate) key = candidate;
    }
    if (!key) return problem(404, "KEY_NOT_FOUND", "Key was not found");
    if (payload.mode === "rotate") {
      const normalized = normalizeKey(payload.key);
      key.status = "revoked";
      key.revokedAt = now(this);
      key.revokedReason = "rotated";
      const replacement = {
        id: randomId(),
        deviceId: device.id,
        keyHash: await keyHash(normalized),
        prefix: normalized.slice(0, 4),
        format: "4x4-crockford",
        status: "active",
        createdAt: now(this),
        activatedAt: now(this),
        expiresAt: now(this) + (payload.ttl_hours ?? 24) * 3_600_000,
        revokedAt: null,
        revokedReason: null,
        replacedByKeyId: null,
        verifyCount: 0,
        lastVerifiedAt: null,
      };
      key.replacedByKeyId = replacement.id;
      this.keys.push(replacement);
      return {
        status: 200,
        body: {
          key_id: replacement.id,
          mode: "rotate",
          status: "active",
          expires_at: iso(this, replacement.expiresAt),
          remaining_seconds: Math.round((replacement.expiresAt - now(this)) / 1000),
          key: formatted,
          replaced_key_id: key.id,
        },
      };
    }
    key.expiresAt = now(this) + (payload.ttl_hours ?? 24) * 3_600_000;
    return {
      status: 200,
      body: {
        key_id: key.id,
        mode: "extend",
        status: key.status,
        expires_at: iso(this, key.expiresAt),
        remaining_seconds: Math.round((key.expiresAt - now(this)) / 1000),
        key: null,
        replaced_key_id: null,
      },
    };
  }

  async revoke(payload) {
    const device = currentDevice(this, payload);
    if (!device) return problem(404, "DEVICE_NOT_FOUND", "Device is not registered");
    const key = payload.key_id
      ? this.keys.find((entry) => entry.id === payload.key_id && entry.deviceId === device.id)
      : null;
    if (!key && payload.key) {
      const digest = await keyHash(normalizeKey(payload.key));
      const candidate = this.keys.find(
        (entry) => entry.deviceId === device.id && entry.keyHash === digest,
      );
      if (candidate) key = candidate;
    }
    if (!key) return problem(404, "KEY_NOT_FOUND", "Key was not found");
    key.status = "revoked";
    key.revokedAt = now(this);
    key.revokedReason = payload.reason ?? "client_revoked";
    return { status: 200, body: { key_id: key.id, revoked_at: iso(this, key.revokedAt) } };
  }

  status(payload, query) {
    const device = currentDevice(this, payload);
    if (!device) return problem(404, "DEVICE_NOT_FOUND", "Device is not registered");
    const key = query.includes("key_id=")
      ? this.keys.find(
          (entry) =>
            entry.id === query.split("key_id=")[1] &&
            entry.deviceId === device.id,
        )
      : this.keys.find((entry) => entry.deviceId === device.id && entry.status === "active") ??
        this.keys.find((entry) => entry.deviceId === device.id && entry.status === "pending");
    if (!key) return problem(404, "KEY_NOT_FOUND", "Key was not found");
    if (key.status === "active" && key.expiresAt !== null && key.expiresAt <= now(this)) {
      key.status = "expired";
    }
    return {
      status: 200,
      body: {
        key_id: key.id,
        status: key.status,
        key_prefix: key.prefix,
        format: key.format,
        activated_at: key.activatedAt ? iso(this, key.activatedAt) : null,
        expires_at: key.expiresAt ? iso(this, key.expiresAt) : null,
        remaining_seconds:
          key.expiresAt !== null ? Math.max(0, Math.round((key.expiresAt - now(this)) / 1000)) : null,
        revoked_at: key.revokedAt ? iso(this, key.revokedAt) : null,
        revoked_reason: key.revokedReason,
        last_verified_at: key.lastVerifiedAt ? iso(this, key.lastVerifiedAt) : null,
        verify_count: key.verifyCount,
      },
    };
  }

  revokeDevice(hwid) {
    const device = this.devices.get(hwid);
    if (!device) return 0;
    device.revokedAt = now(this);
    device.tokenHash = null;
    let count = 0;
    for (const key of this.keys) {
      if (key.deviceId === device.id && key.status !== "revoked") {
        key.status = "revoked";
        key.revokedAt = now(this);
        key.revokedReason = "device_revoked";
        count += 1;
      }
    }
    return count;
  }
}

function currentDevice(server, payload) {
  if (!payload) return null;
  if (payload.device_id) {
    return server.findDevice(payload.device_id);
  }
  return server.devices.get(payload.hwid) ?? null;
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
