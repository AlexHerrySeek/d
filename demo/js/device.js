// Browser stand-in for the platform-native HWID + key storage.
//
// The real Android SDK derives the HWID from non-restricted platform APIs and
// keeps the private key in the Android Keystore; the iOS SDK uses Keychain.
// A browser cannot do either, so this demo stores the private key in
// IndexedDB (never in localStorage) and derives a random, persistent HWID.
// The demo is explicitly a behavioural preview, not a production credential
// store.

import { bytesToBase64Url, utf8ToBytes } from "./b64url.js";
import { canonicalChallenge } from "./canonical.js";

const DB_NAME = "keysystem-demo";
const DB_VERSION = 1;
const STORE = "device";
const HWID_KEY = "hwid";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  });
}

async function withStore(mode, action) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const store = transaction.objectStore(STORE);
      const request = action(store);
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error("transaction aborted"));
    });
  } finally {
    database.close();
  }
}

export async function loadOrCreateHardwareId() {
  const existing = await withStore("readonly", (store) => store.get(HWID_KEY));
  if (typeof existing === "string" && existing.length >= 16) {
    return existing;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  const hwid = `demo-${btoa(binary).replace(/[^A-Za-z0-9_-]/g, "")}`;
  await withStore("readwrite", (store) => store.put(hwid, HWID_KEY));
  return hwid;
}

export async function loadOrCreateDeviceKey() {
  const existing = await withStore("readonly", (store) => store.get("keypair"));
  if (existing && existing.privateKey && existing.publicJwk) {
    const privateKey = await crypto.subtle.importKey(
      "jwk",
      existing.privateKey,
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign"],
    );
    return { privateKey, publicJwk: existing.publicJwk };
  }
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  await withStore("readwrite", (store) => store.put({ privateJwk, publicJwk }, "keypair"));
  return { privateKey: pair.privateKey, publicJwk };
}

export async function signChallenge(privateKey, challenge) {
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    utf8ToBytes(canonicalChallenge(challenge)),
  );
  // WebCrypto emits IEEE P-1363 (r || s) for P-256, which is exactly the wire
  // format the server expects (64 bytes).
  return bytesToBase64Url(new Uint8Array(signature));
}
