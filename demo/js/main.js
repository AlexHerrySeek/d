// Wires the demo UI to the browser KeySystem client and the in-memory server.

import { ApiRequestError, KeySystem, MockTransport } from "./client.js";
import { MockServer } from "./mock-server.js";
import { loadOrCreateDeviceKey, loadOrCreateHardwareId, signChallenge } from "./device.js";
import { generateKey } from "./crockford.js";

const deviceAdapter = {
  platform: "android",
  loadOrCreateHardwareId,
  loadOrCreateDeviceKey,
  signChallenge,
};

const state = {
  client: null,
  server: null,
  currentKey: null,
  keyVisible: false,
};

const elements = {
  deviceId: document.getElementById("fact-device-id"),
  hwid: document.getElementById("fact-hwid"),
  token: document.getElementById("fact-token"),
  initialize: document.getElementById("btn-initialize"),
  reset: document.getElementById("btn-reset"),
  generate: document.getElementById("btn-generate"),
  activate: document.getElementById("btn-activate"),
  keyBox: document.getElementById("key-box"),
  keyValue: document.getElementById("key-value"),
  copy: document.getElementById("btn-copy"),
  ttl: document.getElementById("select-ttl"),
  activateImmediate: document.getElementById("check-activate"),
  replace: document.getElementById("check-replace"),
  inputKey: document.getElementById("input-key"),
  verify: document.getElementById("btn-verify"),
  valid: document.getElementById("btn-valid"),
  status: document.getElementById("btn-status"),
  refresh: document.getElementById("btn-refresh"),
  rotate: document.getElementById("btn-rotate"),
  revoke: document.getElementById("btn-revoke"),
  result: document.getElementById("verify-result"),
  clockShift: document.getElementById("check-clock-shift"),
  clockBack: document.getElementById("check-clock-back"),
  advance: document.getElementById("btn-advance"),
  log: document.getElementById("log"),
  clearLog: document.getElementById("btn-clear-log"),
};

function log(message, level = "info") {
  const item = document.createElement("li");
  const time = document.createElement("time");
  time.textContent = new Date().toLocaleTimeString();
  const text = document.createElement("span");
  text.className = level;
  text.textContent = message;
  item.append(time, text);
  elements.log.append(item);
  elements.log.scrollTop = elements.log.scrollHeight;
}

function clockOffsetMs() {
  const shift = elements.clockShift.checked ? 2 * 3_600_000 : 0;
  const back = elements.clockBack.checked ? -2 * 3_600_000 : 0;
  return shift + back;
}

function displayStatus(status) {
  if (!status) return;
  const offset = clockOffsetMs();
  const remaining = status.remaining_seconds === null ? null : Math.max(0, status.remaining_seconds + Math.round(offset / 1000));
  const expires = status.expires_at ? new Date(new Date(status.expires_at).getTime() + offset).toISOString() : null;
  const lines = [
    `Key ${status.key_id}`,
    `Status: ${status.status}`,
    `Expires: ${expires ?? "—"}`,
    `Remaining (device view): ${remaining === null ? "—" : `${remaining} s`}`,
    `Verifications: ${status.verify_count}`,
  ];
  elements.result.hidden = false;
  elements.result.className = `result ${status.status === "active" ? "ok" : "bad"}`;
  elements.result.innerHTML = `<strong>${status.status === "active" ? "Key is active" : `Key is ${status.status}`}</strong>${lines
    .slice(1)
    .map((line) => `<div>${line}</div>`)
    .join("")}`;
}

function showKey(result) {
  state.currentKey = { key_id: result.key_id, key: result.key };
  elements.keyBox.hidden = false;
  elements.keyValue.textContent = key;
  elements.keyValue.dataset.value = key;
  state.keyVisible = true;
  elements.activate.disabled = false;
  elements.verify.disabled = false;
  elements.valid.disabled = false;
  elements.status.disabled = false;
  elements.refresh.disabled = false;
  elements.rotate.disabled = false;
  elements.revoke.disabled = false;
  log(`Key generated: ${key}`, "ok");
  log("Store this key now — the server keeps only its HMAC digest.", "warn");
}

function keyFromInputOrCurrent() {
  const typed = elements.inputKey.value.trim();
  return typed || state.currentKey?.key;
}

async function run(action) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof ApiRequestError) {
      log(`${error.code}: ${error.detail}`, "bad");
    } else {
      log(error.message ?? String(error), "bad");
    }
    return null;
  }
}

async function initialize() {
  elements.initialize.disabled = true;
  try {
    state.server = new MockServer();
    state.client = new KeySystem({
      transport: new MockTransport(state.server),
      device: deviceAdapter,
    });
    await state.client.initialize({ appId: "00000000-0000-0000-0000-000000000001" });
    const hwid = await state.client.getHWID();
    elements.deviceId.textContent = state.client.deviceId;
    elements.hwid.textContent = hwid;
    elements.token.textContent = "not issued";
    elements.generate.disabled = false;
    log(`Registered device ${state.client.deviceId}`, "ok");
    log(`HWID ${hwid}`, "info");
  } catch (error) {
    log(error.message ?? String(error), "bad");
  } finally {
    elements.initialize.disabled = false;
  }
}

async function generate() {
  const ttl = Number(elements.ttl.value);
  const result = await run(() =>
    state.client.generateKey({
      activate: elements.activateImmediate.checked,
      ttlHours: ttl,
      replace: elements.replace.checked,
    }),
  );
  if (!result) return;
  showKey(result);
  log(`Generated key ${result.key_prefix}… (status ${result.status})`, "ok");
  elements.token.textContent = "issued (cached in memory)";
  displayStatus(result);
}

async function activate() {
  const key = keyFromInputOrCurrent();
  if (!key) {
    log("Enter or generate a key first", "warn");
    return;
  }
  const result = await run(() => state.client.activateKey(key, { ttlHours: Number(elements.ttl.value) }));
  if (result) {
    log(`Activated key ${result.key_prefix}…`, "ok");
    displayStatus(result);
  }
}

async function verify() {
  const key = keyFromInputOrCurrent();
  if (!key) {
    log("Enter or generate a key first", "warn");
    return;
  }
  const result = await run(() => state.client.verifyKey(key));
  if (!result) return;
  if (result.valid) {
    log(`Verified key ${result.key_prefix}… valid`, "ok");
  } else {
    log(`Verification failed: ${result.reason}`, "bad");
  }
  elements.result.hidden = false;
  elements.result.className = `result ${result.valid ? "ok" : "bad"}`;
  elements.result.innerHTML = `<strong>${result.valid ? "Valid key" : "Invalid key"}</strong><div>reason: ${result.reason ?? "—"}</div><div>key: ${result.key_id ?? "—"}</div>`;
}

async function checkValid() {
  const key = keyFromInputOrCurrent();
  if (!key) return;
  const valid = await run(() => state.client.isKeyValid(key));
  if (typeof valid === "boolean") {
    log(`isKeyValid() → ${valid}`, valid ? "ok" : "bad");
  }
}

async function status() {
  const keyId = state.currentKey?.key_id;
  if (!keyId) {
    log("Generate a key first", "warn");
    return;
  }
  const result = await run(() => state.client.getStatus(keyId));
  if (result) {
    log(`Status ${result.status}`, result.status === "active" ? "ok" : "warn");
    displayStatus(result);
  }
}

async function refresh() {
  const keyId = state.currentKey?.key_id;
  if (!keyId) {
    log("Generate a key first", "warn");
    return;
  }
  const result = await run(() =>
    state.client.refreshKey({ keyId, mode: "extend", ttlHours: Number(elements.ttl.value) }),
  );
  if (result) {
    log(`Extended key to ${result.expires_at}`, "ok");
    displayStatus(result);
  }
}

async function rotate() {
  const keyId = state.currentKey?.key_id;
  if (!keyId) {
    log("Generate a key first", "warn");
    return;
  }
  const newKey = await run(async () => {
    const pair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    // The replacement key is generated with the same Crockford generator used
    // by the server; only the public half matters for rotation.
    const formatted = generateKey();
    return formatted;
  });
  if (!newKey) return;
  const result = await run(() =>
    state.client.rotateKey(keyId, newKey, Number(elements.ttl.value)),
  );
  if (!result) return;
  log("Rotated key", "ok");
  showKey({ key_id: result.key_id, key: newKey });
}

async function revoke() {
  const keyId = state.currentKey?.key_id;
  if (!keyId) {
    log("Generate a key first", "warn");
    return;
  }
  const result = await run(() => state.client.revokeKey(keyId, "demo_revocation"));
  if (result) {
    log(`Revoked key ${keyId}`, "warn");
    elements.result.hidden = false;
    elements.result.className = "result bad";
    elements.result.innerHTML = `<strong>Key revoked</strong><div>${result.revoked_at}</div>`;
  }
}

function advanceServerClock(hours) {
  if (!state.server) return;
  const step = hours * 3_600_000;
  state.server.offsetMs = (state.server.offsetMs ?? 0) + step;
  state.server.clock.now = () => Date.now() + state.server.offsetMs;
  log(`Server clock advanced by ${hours} h`, "warn");
}

elements.initialize.addEventListener("click", initialize);
elements.generate.addEventListener("click", generate);
elements.activate.addEventListener("click", activate);
elements.verify.addEventListener("click", verify);
elements.valid.addEventListener("click", checkValid);
elements.status.addEventListener("click", status);
elements.refresh.addEventListener("click", refresh);
elements.rotate.addEventListener("click", rotate);
elements.revoke.addEventListener("click", revoke);
elements.copy.addEventListener("click", async () => {
  const value = elements.keyValue.dataset.value;
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    log("Key copied to clipboard", "info");
  } catch {
    log("Clipboard unavailable in this browser", "warn");
  }
});
elements.advance.addEventListener("click", () => advanceServerClock(1));
elements.clearLog.addEventListener("click", () => {
  elements.log.replaceChildren();
});
elements.reset.addEventListener("click", () => {
  state.client = null;
  state.server = null;
  state.currentKey = null;
  elements.deviceId.textContent = "—";
  elements.hwid.textContent = "—";
  elements.token.textContent = "not issued";
  elements.keyBox.hidden = true;
  elements.keyValue.textContent = "";
  elements.keyValue.dataset.value = "";
  elements.inputKey.value = "";
  elements.result.hidden = true;
  elements.generate.disabled = true;
  elements.activate.disabled = true;
  elements.verify.disabled = true;
  elements.valid.disabled = true;
  elements.status.disabled = true;
  elements.refresh.disabled = true;
  elements.rotate.disabled = true;
  elements.revoke.disabled = true;
  elements.log.replaceChildren();
  log("Demo state reset", "info");
});

log("Ready. Click “Initialize device” to begin.", "info");
