# Security model

## Threat model

ZUME protects licence issuance and key lifecycle operations against:

- credential replay and device impersonation;
- key exfiltration from storage or logs;
- client-side tampering of expiry, revocation or checkpoint state;
- abuse of key-generation and checkpoint endpoints;
- privilege escalation inside the admin dashboard.

HWID fingerprinting reduces casual sharing but is not a hardware root of trust.
A determined attacker with physical control of a device can alter or spoof the
fingerprint. Applications that need a stronger signal should additionally use
Android Play Integrity or Apple App Attest and treat the attestation verdict as
an input to their own policy.

## Identifier handling

| Data | Storage | Notes |
| --- | --- | --- |
| HWID | `devices.hwid_hash` | `HMAC-SHA-256(pepper, hwid)`. Raw value never stored. |
| Device token | `devices.token_hash` | SHA-256 of the token; plaintext returned once. |
| API client secret | `api_clients.secret_hash` | SHA-256; plaintext returned once. |
| Checkpoint token | `checkpoint_completions.token_hash` | SHA-256; plaintext never stored. |
| Key material | `keys.key_value` | AES-256-GCM envelope. |
| Passwords | Supabase Auth | Delegated to Supabase Auth; never handled by this app. |

IMEI, serial numbers, MAC addresses and other restricted identifiers are not
collected. The `hwid` field is application-defined; clients should use a stable,
privacy-reviewed fingerprint.

## Key encryption

Key material is encrypted with AES-256-GCM:

```
v1.<base64url(iv)>.<base64url(authTag)>.<base64url(ciphertext)>
```

- 12-byte random IV per encryption, 16-byte authentication tag.
- `KEY_ENCRYPTION_KEY` must be exactly 32 bytes after base64 decoding.
- Decryption failures are treated as integrity failures and never downgraded.
- Ciphertexts are never logged; error responses do not include key material.

## Authentication and authorization

1. **Admin routes.** `src/middleware.ts` protects `/admin/:path*`. Server
   handlers additionally verify the Supabase session and the `admin_roles` entry
   for the current user, so a valid non-admin session cannot reach privileged
   operations.
2. **Public API.** Device endpoints authenticate with a device token (header or
   cookie). The token is hashed and compared with `timingSafeEqual`; failures
   write an `authentication_logs` row.
3. **Key operations.** A key can only be activated, refreshed, revoked or
   verified by the device bound to it. Binding mismatch returns `403` and does
   not disclose the key.
4. **Checkpoint completion.** Completion is derived from server-side session
   metadata and checkpoint state. A client-supplied `completed: true` flag has
   no effect.

## Expiry and revocation

`expires_at` and `revoked_at` are authoritative on the server. The `/key` page
countdown is a display-only convenience; it never extends or shortens validity.
Every read path checks status and expiry before returning plaintext.

## Rate limiting

- Per-IP sliding windows protect registration, checkpoint and key endpoints.
- Per-device-token limits protect repeated verification attempts.
- Admin endpoints use the same IP window plus session checks.
- Limits are process-local by default; production deployments behind multiple
  instances should add a shared store (for example a Postgres-backed counter or
  the Supabase Edge Function rate limiter).

## Audit logging

`authentication_logs` records authentication outcomes, `admin_logs` records
administrator actions, `key_history` records key lifecycle transitions and
`api_usage` records request telemetry. Logs contain identifiers and outcomes,
never plaintext keys or tokens.

## Operational guidance

- Rotate `KEY_ENCRYPTION_KEY` and `HWID_PEPPER` on a schedule; rotation requires
  a planned re-encryption/migration step.
- Restrict the service-role key to the server runtime and secret manager.
- Enable Supabase database backups and point-in-time recovery.
- Send audit logs to a separate retention system if required by policy.
- Review `api_usage` and `authentication_logs` for anomalous patterns.
