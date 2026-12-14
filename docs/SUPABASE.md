# Supabase Deployment

Supabase runs managed PostgreSQL, so the KeySystem schema can be applied directly
to a new Supabase project. The schema uses only stock PostgreSQL features
(enum types, partial unique indexes, `gen_random_uuid()`); no Supabase-specific
extensions are required.

> **Do not apply this schema to an existing shared Supabase project.** The
> account currently has a project (`tbasviavzeckorbenwiq`) used by other
> applications. KeySystem tables would coexist with that project's tables and
> migrations; use a dedicated project instead.

## 1. Create a project

In the Supabase dashboard (or via the Supabase API), create a project in the
organization that owns your applications. Note the **Project reference**
(`xxxxxxxxxxxxxxxxxxxxxx`) and database password.

## 2. Apply the schema

Open the project's SQL editor and run
`migrations/supabase/0001_initial.sql`, or apply it from the CLI:

```bash
psql "postgresql://postgres.<project-ref>:<password>@db.<project-ref>.supabase.co:5432/postgres" \
  -f migrations/supabase/0001_initial.sql
```

The file creates all 14 tables, the four enum types, the partial unique indexes,
and the default application row (`slug = 'default'`).

## 3. Connection string

Use Supabase's **Session pooler** (port 6543) or the direct connection (port
5432) depending on your network path:

```
postgresql+psycopg://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
```

Set it as `DATABASE_URL` for the API. If Alembic is used instead, run
`alembic upgrade head` against an empty database; if the SQL above was already
applied, stamp the baseline first:

```bash
alembic stamp head
```

## 4. Required settings

In addition to `DATABASE_URL`, production requires:

- `KEY_HASH_PEPPER` (≥ 32 characters, secret)
- `RESPONSE_SIGNING_PRIVATE_KEY_PEM` or `RESPONSE_SIGNING_PRIVATE_KEY_FILE`
- `KEY_SIGNING_KEY_ID`
- `ENFORCE_HTTPS=true`
- `ENVIRONMENT=production`

Keep the pepper and signing key in a secret manager; never put them in the
repository or in Supabase's client-visible environment.

## 5. Verifying the deployment

```bash
curl https://<api-host>/healthz
curl https://<api-host>/readyz
curl https://<api-host>/api/public/config
```

`/readyz` performs a database round-trip, so it fails until the connection
string and schema are correct.
