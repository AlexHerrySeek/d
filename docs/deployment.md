# Deployment guide

## Production checklist

Before exposing the service:

1. `NODE_ENV=production`.
2. `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` point to the
   production Supabase project.
3. `SUPABASE_SERVICE_ROLE_KEY` is set only in the server runtime.
4. `KEY_ENCRYPTION_KEY` and `HWID_PEPPER` are strong, unique and not committed.
5. Migration `20261214000000_0001_zume_hwid_system.sql` has been applied.
6. At least one administrator exists in `admin_roles`.
7. HTTPS is terminated in front of the app; `Secure` cookies are sent.
8. Backups and monitoring are enabled.

## Build and run

```bash
npm ci
npm run build
npm start -- -p 3000
```

The build is static for marketing pages and server-rendered for authenticated
routes. API routes run in the same Node process; no separate backend service is
required.

## Database migrations

```bash
supabase link --project-ref <ref>
supabase db push          # apply pending migrations
supabase db lint          # optional schema lint
```

Migration files are immutable once applied. Add a new timestamped file rather
than editing an existing one.

## Reverse proxy and headers

- Forward `x-forwarded-for`, `x-real-ip` and `x-request-id`.
- Do not strip `authorization` headers.
- If `TRUSTED_PROXY_CIDRS` is set, ensure the proxy addresses are listed.
- Cookies rely on `Secure` and `SameSite=Lax`; configure the app behind HTTPS.

## Scaling notes

- The default rate limiter is in-process. Run a single instance or replace it
  with a shared counter before horizontal scaling.
- Webhook delivery runs in-process; long queues should be drained by a
  scheduled job in multi-instance deployments.
- Key decryption uses the shared `KEY_ENCRYPTION_KEY`; all instances must use
  the same value.

## Smoke test

```bash
curl -s https://<domain>/api/health
curl -s https://<domain>/api/key/status -H 'content-type: application/json' \
  -d '{"deviceId":"<uuid>","deviceToken":"<token>"}'
```
