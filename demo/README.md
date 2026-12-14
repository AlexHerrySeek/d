# Browser demo — `getKey` flow

A self-contained preview of the key-generation and verification flow. No build
step and no backend are required.

```bash
python3 -m http.server 8080
# open http://127.0.0.1:8080
```

## What it demonstrates

1. **Device identity** — a random HWID and a P-256 key pair are generated once
   and persisted in IndexedDB. The native SDKs use Android Keystore / iOS
   Keychain instead; a browser cannot access either, so this is an explicit
   behavioural stand-in, not a credential store.
2. **Registration** — `POST /api/device/register` with `hwid`, `platform`, and
   the public JWK.
3. **Challenge/response** — a single-use challenge is signed with the private
   key and exchanged for a bearer token.
4. **Key generation** — the server-side generator returns a Crockford-Base32 key
   once; only its digest is retained.
5. **Activation** — a pending key becomes active with a server-computed expiry.
6. **Verification** — the server decides validity; the client only displays the
   result.
7. **Server-side expiry** — advancing the demo server clock past a key's expiry
   invalidates it immediately, regardless of the device clock.

## Architecture

| File | Role |
| --- | --- |
| `js/crockford.js` | Alphabet, unbiased generation, normalization |
| `js/b64url.js` | base64url and SHA-256 helpers |
| `js/canonical.js` | Canonical request and challenge strings |
| `js/request-signing.js` | ECDSA signing of outbound requests |
| `js/device.js` | IndexedDB-backed HWID and P-256 key pair |
| `js/mock-server.js` | In-memory replica of the server's key rules |
| `js/client.js` | `KeySystem` client mirroring both native SDKs |
| `js/main.js` | UI wiring |

The canonical strings and signing rules match
`src/keysystem/crypto/signature.py` byte for byte. The mock server mirrors the
production rules — one active key per device, single-use challenges, nonce
replay detection, HMAC-style key digests, and expiry computed from the server
clock — but it is **not** a security boundary and must never be used to protect
real keys.

## Deployment

`demo/` is a static site with no build step. `vercel.json` pins
`"framework": "other"` with empty build and install commands and
`"outputDirectory": "."`, so a Vercel project whose root directory is `demo`
serves the files exactly as committed.

A Vercel project named `hwid-key-system` was created in the `Rosie Team`
account and linked to this repository with root directory `demo` and empty
build/install commands. Creating the first deployment through the API used in
this session was rejected because the deployment endpoint requires a framework
value that the connector cannot forward; the deployment itself is still
pending. Either press "Deploy" on the project in the Vercel dashboard or run
`vercel --prod` from a checkout — both use the same static configuration.

## Security notes

- The demo never contacts the reference API; all state is in memory.
- The private key is stored in IndexedDB for convenience. Production apps must
  use platform-backed keystores.
- The demo widens the request timestamp window to two hours so the clock
  control can demonstrate expiry; production uses 300 seconds.
- Keys generated in the demo are illustrative only and must not be reused.
