# Supabase setup guide

## 1. Create a project

1. Open [supabase.com](https://supabase.com) and create a project.
2. Choose a strong database password and save it.
3. Wait for the project to finish provisioning.

## 2. Collect credentials

From **Project Settings → API**:

- Project URL → `NEXT_PUBLIC_SUPABASE_URL`
- `anon` public key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `service_role` secret key → `SUPABASE_SERVICE_ROLE_KEY`

From **Project Settings → Database → Connection string** you can confirm the
region and pooler settings; the application itself uses the HTTP API keys above.

## 3. Apply the schema

```bash
npm install -g supabase
supabase login
supabase link --project-ref <project-ref>
supabase db push
```

`supabase db push` applies every file in `supabase/migrations/` in timestamp
order and records it in `supabase_migrations.schema_migrations`.

To verify:

```bash
supabase db lint
```

## 4. Enable authentication

In **Authentication → Providers**, enable Email/Password (and OAuth providers as
needed). Admin users sign in through the same Supabase Auth instance.

Create the first administrator by inserting into `admin_roles`:

```sql
insert into admin_roles (user_id, role, granted_by)
values ('<supabase-user-uuid>', 'owner', '<supabase-user-uuid>');
```

Grant additional roles:

```sql
insert into admin_roles (user_id, role, granted_by)
values ('<user-uuid>', 'admin', '<owner-uuid>');
```

Roles are `owner`, `admin` and `support`.

## 5. Configure email templates (optional)

Checkpoint steps that send verification email use the Supabase Auth template
system. Customise the confirmation template in **Authentication → Email
Templates**; the application never handles password or magic-link secrets.

## 6. Local development

```bash
supabase start          # requires Docker
supabase db reset       # applies migrations + seed
supabase status
```

Copy the printed `ANON_KEY`, `SERVICE_ROLE_KEY` and `API_URL` into `.env.local`.
When using the local stack, set `NEXT_PUBLIC_SUPABASE_URL` to
`http://localhost:54321` and keep the JWT secret from `supabase status`.

## 7. Row Level Security

RLS is enabled on every table. Sensitive tables (`devices`, `keys`, `key_history`,
`api_clients`, `checkpoint_completions`, `authentication_logs`, `admin_logs`)
have no browser-facing policies; all access goes through server-side code using
the service-role client. Public tables expose only the policies needed for
authentication and profile lookups.

## 8. Postgres changes

After changing a migration, run `supabase db push` against staging first, then
production. Do not edit applied migrations; add a new timestamped file.

## 9. Bootstrap the first administrator

Administrator accounts are ordinary Supabase Auth users plus a row in
`admin_roles` (and a matching `profiles` row). Until one exists, `/admin` redirects
to `/login` and the console is unreachable.

The supported path is the Auth **Admin API** (`supabase.auth.admin.users.create`)
or the dashboard's **Authentication → Users → Add user**, because it hashes the
password with GoTrue's own bcrypt settings and marks the address confirmed.

If you need to do it with SQL instead, the password must be a bcrypt hash that
GoTrue accepts (`$2a$`, `$2b$`, or `$2c$`), and the user must be confirmed:

```sql
-- hash example (Python): bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=12))
insert into auth.users (
  id, email, encrypted_password, email_confirmed_at, is_anonymous,
  raw_app_meta_data, raw_user_meta_data
) values (
  gen_random_uuid(), 'admin@example.com', '<bcrypt-hash>', now(), false,
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Administrator"}'
);

insert into profiles (id, email, full_name)
select id, email, coalesce(raw_user_meta_data->>'full_name', '') from auth.users
where email = 'admin@example.com';

insert into admin_roles (user_id, role)
select id, 'admin' from auth.users where email = 'admin@example.com';
```

Notes:

- `confirmed_at` is derived from `email_confirmed_at`; do not insert it directly.
- `role` accepts `owner`, `admin` or `moderator`. `requireAdminIdentity` accepts
  `owner` and `admin`; `moderator` can read but cannot perform privileged actions.
- `profiles` and `admin_roles` are intentionally not writable through the
  frontend (no client policies), so administrators cannot be self-granted.
