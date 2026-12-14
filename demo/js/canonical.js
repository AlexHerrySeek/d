// Canonical strings must match src/keysystem/crypto/signature.py byte for byte.
//
// Request: KEYSYSTEM-REQUEST-V1\n{METHOD}\n{PATH}\n{QUERY}\n{SHA256(body)}\n{TIMESTAMP_MS}\n{NONCE}
// Challenge: KEYSYSTEM-CHALLENGE-V1\n{challenge}

import { bytesToBase64Url, sha256Hex, utf8ToBytes } from "./b64url.js";

export function canonicalChallenge(challenge) {
  return `KEYSYSTEM-CHALLENGE-V1\n${challenge}`;
}

export async function canonicalRequest({
  method,
  path,
  query = "",
  body,
  timestampMs,
  nonce,
}) {
  const bodyBytes =
    typeof body === "string" ? utf8ToBytes(body) : new Uint8Array(body ?? []);
  const bodyHash = await sha256Hex(bodyBytes);
  return [
    "KEYSYSTEM-REQUEST-V1",
    method.toUpperCase(),
    path,
    query,
    bodyHash,
    String(timestampMs),
    nonce,
  ].join("\n");
}

export function randomNonce(bytes = 32) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return bytesToBase64Url(buffer);
}

export function randomId() {
  return crypto.randomUUID();
}
