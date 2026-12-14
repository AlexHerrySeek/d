import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  registerDevice: vi.fn(),
  authenticateDevice: vi.fn(),
  resolveApplication: vi.fn(),
  createCheckpointSession: vi.fn(),
  getKeyByHash: vi.fn(),
  writeAuthenticationLog: vi.fn(),
  getAppId: vi.fn(),
}));

vi.mock("@/lib/services/devices", () => ({
  registerDevice: mocks.registerDevice,
  resolveApplication: mocks.resolveApplication,
}));

vi.mock("@/lib/auth/device", () => ({
  authenticateDevice: mocks.authenticateDevice,
  authenticateDeviceWithTokenValue: vi.fn().mockResolvedValue(mocks.authenticateDevice()),
}));

vi.mock("@/lib/services/checkpoints", () => ({
  createCheckpointSession: mocks.createCheckpointSession,
}));

vi.mock("@/lib/services/keys", () => ({
  getKeyByHash: mocks.getKeyByHash,
  appendKeyHistory: vi.fn(),
}));

vi.mock("@/lib/security/audit", () => ({
  writeAuthenticationLog: mocks.writeAuthenticationLog,
}));

vi.mock("@/lib/config", () => ({
  getAppId: mocks.getAppId,
}));

import { POST as registerDevice } from "@/app/api/device/register/route";
import { GET as keyHistory } from "@/app/api/key/history/route";
import { POST as keyVerify } from "@/app/api/key/verify/route";
import { POST as checkpointCreate } from "@/app/api/checkpoint/create/route";
import { GET as health } from "@/app/api/health/route";

const DEVICE_ID = "f1c2a3b4-1234-4abc-9def-0123456789ab";
const APP_ID = "11111111-1111-4111-8111-111111111111";
const DEVICE_TOKEN = "device-token-0123456789abcdef";

let ipSequence = 0;
const nextIp = () => `198.51.100.${(ipSequence += 1) % 250 + 1}`;

function request(url: string, body: Record<string, unknown> = { deviceId: DEVICE_ID }) {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${DEVICE_TOKEN}`,
      "x-forwarded-for": nextIp(),
    },
    body: JSON.stringify(body),
  });
}

function requestFrom(url: string, ip: string, body: Record<string, unknown>) {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${DEVICE_TOKEN}`,
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

function deviceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: DEVICE_ID,
    device_id: DEVICE_ID,
    app_id: APP_ID,
    hwid_hash: "hash",
    device_token_hash: "hash",
    platform: "android",
    status: "active",
    key_id: null,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    last_seen_at: null,
    last_verified_at: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getAppId.mockReturnValue(APP_ID);
  mocks.registerDevice.mockResolvedValue({
    device: deviceRow(),
    application: { id: APP_ID, name: "Demo App", slug: "demo" },
    token: DEVICE_TOKEN,
    isNew: true,
  });
  mocks.authenticateDevice.mockResolvedValue({
    device: deviceRow(),
    token: DEVICE_TOKEN,
    requestContext: { requestId: "req-1", ip: "127.0.0.1", userAgent: "test" },
  });
  mocks.resolveApplication.mockResolvedValue({ id: APP_ID, name: "Demo App", slug: "demo" });
});

describe("public API integration", () => {
  it("health endpoint reports ok", async () => {
    const response = await health(new NextRequest("http://localhost/api/health"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("ok");
  });

  it("registers a device and returns a one-time token", async () => {
    const response = await registerDevice(request("http://localhost/api/device/register", { deviceId: DEVICE_ID, hwid: "android:test-hwid" }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.deviceId).toBe(DEVICE_ID);
    expect(body.deviceToken).toBe(DEVICE_TOKEN);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("zume_device=");
    expect(cookie).toContain("HttpOnly");
  });

  it("returns a configuration error when no application is configured", async () => {
    mocks.getAppId.mockReturnValue("");
    const response = await registerDevice(request("http://localhost/api/device/register", { deviceId: DEVICE_ID, hwid: "android:test-hwid" }));
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.code).toBe("CONFIG_ERROR");
    expect(body.error.message).toMatch(/application/i);
  });

  it("enforces the per-IP registration limit", async () => {
    const url = `http://localhost/api/device/register?burst=${Date.now()}`;
    const ip = "198.51.100.99";
    for (let index = 0; index < 30; index += 1) {
      const response = await registerDevice(requestFrom(url, ip, { deviceId: DEVICE_ID, hwid: "android:test-hwid" }));
      expect(response.status).toBe(200);
    }
    const limited = await registerDevice(requestFrom(url, ip, { deviceId: DEVICE_ID, hwid: "android:test-hwid" }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    const body = await limited.json();
    expect(body.error.code).toBe("RATE_LIMITED");
  });

  it("returns 401 for an unknown key", async () => {
    mocks.getKeyByHash.mockResolvedValue(null);
    const response = await keyVerify(request("http://localhost/api/key/verify", { key: "ZUME-TEST-KEY", deviceId: DEVICE_ID }));
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.error.code).toBe("UNAUTHORIZED");
    expect(mocks.writeAuthenticationLog).toHaveBeenCalledWith(
      "verify_key",
      false,
      expect.objectContaining({ failure_reason: "invalid_key" }),
      expect.anything(),
    );
  });

  it("returns 403 when the key is bound to another device", async () => {
    mocks.getKeyByHash.mockResolvedValue({ id: "key-1", device_id: "someone-else", app_id: APP_ID, status: "active", expires_at: null, revoked_at: null });
    const response = await keyVerify(request("http://localhost/api/key/verify", { key: "ZUME-TEST-KEY", deviceId: DEVICE_ID }));
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error.message).toMatch(/different device/i);
  });

  it("reports an already-issued key without creating a checkpoint session", async () => {
    mocks.createCheckpointSession.mockResolvedValue({
      alreadyHasKey: true,
      key: { id: "key-1", status: "active", expires_at: "2026-12-15T00:00:00.000Z" },
      sessionId: null,
      token: null,
      checkpoints: [],
      expiresAt: null,
    });
    const response = await checkpointCreate(request("http://localhost/api/checkpoint/create"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.alreadyHasKey).toBe(true);
    expect(body.key.id).toBe("key-1");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("requires a deviceId for key history", async () => {
    const response = await keyHistory(new NextRequest("http://localhost/api/key/history"));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });
});
