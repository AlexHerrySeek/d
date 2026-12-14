# Vercel deployment guide

## 1. Import the repository

1. Push the branch to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Vercel auto-detects Next.js and uses the `build` and `output` defaults.

## 2. Configure environment variables

Add the following under **Settings → Environment Variables** for Production,
Preview and Development as appropriate.

| Name | Scope | Value |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | all | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | all | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | production/preview | Server-only service-role key |
| `KEY_ENCRYPTION_KEY` | production/preview | 32-byte base64 AES key |
| `HWID_PEPPER` | production/preview | Random pepper |
| `CHECKPOINT_TOKEN_SECRET` | production/preview | Optional override |
| `NEXT_PUBLIC_APP_ID` | all | Optional fallback application UUID |

Never place `SUPABASE_SERVICE_ROLE_KEY` in a `NEXT_PUBLIC_*` variable. Vercel
injects server-only variables into server bundles only.

## 3. Apply database migrations

Migrations are not applied automatically by Vercel. Run them once against the
target project:

```bash
supabase link --project-ref <production-ref>
supabase db push
```

Preview deployments should point to a staging Supabase project with its own
migration run.

## 4. Deploy

```bash
vercel --prod
```

or push to the production branch and let the Git integration deploy.

## 5. Post-deploy verification

```bash
curl -i https://<production-domain>/api/health
curl -i https://<production-domain>/login
```

Then sign in and confirm `/admin` loads, create an application, and run the
Android or iOS demo through `/getkey`.

## Custom domains and HTTPS

Attach the domain in **Settings → Domains**. Vercel provisions TLS automatically.
Cookies are marked `Secure`; a local `http://` deployment will not persist them.

## Rollbacks

Redeploy a previous commit from the Vercel dashboard. Because migrations are
additive and forward-only, rolling back application code does not roll back the
database; ensure new code tolerates older schema where necessary.
