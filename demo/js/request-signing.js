// Signs an outbound device request exactly as the native SDKs do.

import { bytesToBase64Url, utf8ToBytes } from "./b64url.js";
import { canonicalRequest, randomNonce } from "./canonical.js";

export async function signRequest({
  privateKey,
  method,
  path,
  query = "",
  body,
  now = () => Date.now(),
}) {
  const timestampMs = now();
  const nonce = randomNonce(32);
  const canonical = await canonicalRequest({
    method,
    path,
    query,
    body,
    timestampMs,
    nonce,
  });
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    utf8ToBytes(canonical),
  );
  return {
    headers: {
      "X-Key-System-Timestamp": String(timestampMs),
      "X-Key-System-Nonce": nonce,
      "X-Key-System-Signature": bytesToBase64Url(new Uint8Array(signature)),
    },
  };
}
