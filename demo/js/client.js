// Browser counterpart of the native SDK surface.
//
// The public methods mirror the Android/iOS SDKs:
//   initialize(), getHWID(), generateKey(), activateKey(), verifyKey(),
//   isKeyValid(), getStatus(), refreshKey(), revokeKey()
// Every request is signed with the device's P-256 key and carries a fresh
// nonce, exactly like the native libraries.

import { signRequest } from "./request-signing.js";

export class ApiRequestError extends Error {
  constructor(code, detail, status) {
    super(detail);
    this.name = "ApiRequestError";
    this.code = code;
    this.status = status;
  }
}

export function ensureOk(response) {
  if (response.status >= 400) {
    const body = response.body ?? {};
    throw new ApiRequestError(body.code ?? "ERROR", body.detail ?? "Request failed", response.status);
  }
  return response.body;
}

export class KeySystem {
  #transport;
  #device;
  #token = null;
  #deviceId = null;
  #hwid = null;
  #tokenExpiresAt = 0;

  constructor({ transport, device }) {
    this.#transport = transport;
    this.#device = device;
  }

  get deviceId() {
    return this.#deviceId;
  }

  get isAuthenticated() {
    return Boolean(this.#token);
  }

  async initialize({ appId } = {}) {
    const hwid = await this.#device.loadOrCreateHardwareId();
    const keypair = await this.#device.loadOrCreateDeviceKey();
    this.#deviceId = null;
    const response = await this.#transport.fetch({
      method: "POST",
      path: "/api/device/register",
      body: JSON.stringify({
        hwid,
        platform: this.#device.platform,
        public_key: keypair.publicJwk,
        app_id: appId,
        client_version: "demo-1.0.0",
      }),
      headers: {},
    });
    const body = ensureOk(response);
    this.#deviceId = body.device_id;
    this.#hwid = hwid;
    return this;
  }

  async getHWID() {
    if (!this.#hwid) {
      throw new Error("KeySystem.initialize() must run before getHWID()");
    }
    return this.#hwid;
  }

  async #authenticate() {
    if (this.#token && this.#tokenExpiresAt > Date.now() + 60_000) {
      return;
    }
    const hwid = await this.getHWID();
    const keypair = await this.#device.loadOrCreateDeviceKey();
    const challengeResponse = await this.#transport.fetch({
      method: "POST",
      path: "/api/device/challenge",
      body: JSON.stringify({ hwid }),
      headers: {},
    });
    const challenge = ensureOk(challengeResponse);
    const signature = await this.#device.signChallenge(keypair.privateKey, challenge.challenge);
    const verifyResponse = await this.#transport.fetch({
      method: "POST",
      path: "/api/device/verify",
      body: JSON.stringify({
        hwid,
        challenge_id: challenge.challenge_id,
        challenge: challenge.challenge,
        signature,
      }),
      headers: {},
    });
    const token = ensureOk(verifyResponse);
    this.#token = token.token;
    this.#tokenExpiresAt = new Date(token.expires_at).getTime();
    this.#deviceId = token.device_id;
    return token;
  }

  async #request({ method, path, query = "", body = undefined }) {
    await this.#authenticate();
    const normalizedQuery = query.replace(/^\?/, "");
    const keypair = await this.#device.loadOrCreateDeviceKey();
    const serialized = body === undefined ? "" : JSON.stringify(body);
    const { headers } = await signRequest({
      privateKey: keypair.privateKey,
      method,
      path,
      query: normalizedQuery,
      body: serialized,
    });
    return this.#transport.fetch({
      method,
      path,
      query: normalizedQuery,
      body: serialized,
      headers: {
        ...headers,
        "X-Demo-Device-Id": this.#deviceId,
        "X-Demo-Device-Token": this.#token,
      },
    });
  }

  async generateKey({ activate = true, ttlHours = 24, replace = true } = {}) {
    const response = await this.#request({
      method: "POST",
      path: "/api/key/generate",
      body: { activate, ttl_hours: ttlHours, replace },
    });
    return ensureOk(response);
  }

  async activateKey(key, { ttlHours = 24 } = {}) {
    const response = await this.#request({
      method: "POST",
      path: "/api/key/activate",
      body: { key, ttl_hours: ttlHours },
    });
    return ensureOk(response);
  }

  async verifyKey(key) {
    const response = await this.#request({
      method: "POST",
      path: "/api/key/verify",
      body: { key },
    });
    return ensureOk(response);
  }

  async isKeyValid(key) {
    const result = await this.verifyKey(key);
    return result.valid === true;
  }

  async getStatus(keyId) {
    const query = keyId ? `?key_id=${encodeURIComponent(keyId)}` : "";
    const response = await this.#request({ method: "GET", path: "/api/key/status", query });
    return ensureOk(response);
  }

  async refreshKey({ keyId, key, mode = "extend", ttlHours = 24 } = {}) {
    const response = await this.#request({
      method: "POST",
      path: "/api/key/refresh",
      body: { key_id: keyId, key, mode, ttl_hours: ttlHours },
    });
    return ensureOk(response);
  }

  async rotateKey(keyId, newKey, ttlHours = 24) {
    return this.refreshKey({ keyId, key: newKey, mode: "rotate", ttlHours });
  }

  async revokeKey(keyId, reason) {
    const response = await this.#request({
      method: "POST",
      path: "/api/key/revoke",
      body: { key_id: keyId, reason },
    });
    return ensureOk(response);
  }

}

export class MockTransport {
  constructor(server) {
    this.server = server;
  }

  fetch(request) {
    return this.server.handle(request);
  }
}

export class HttpTransport {
  constructor({ baseUrl }) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  async fetch({ method, path, query = "", body = "", headers = {} }) {
    const suffix = query ? `${path}${query.startsWith("?") ? "" : "?"}${query}` : path;
    const response = await fetch(`${this.baseUrl}${suffix}`, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: method === "GET" || method === "HEAD" ? undefined : body,
    });
    const text = await response.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { detail: text };
      }
    }
    return { status: response.status, body: parsed };
  }
}
