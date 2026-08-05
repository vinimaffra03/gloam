# Gloam API deployment boundary

The API must start with `NODE_ENV=production`. Missing or unknown runtime values fail startup before Nest creates the application.

`gloam_api` is a non-login capability role created by the Supabase migrations. Provision a separate login through the deployment secret manager, then grant only the API capability role:

```sql
create role gloam_runtime
  login
  password '<secret-manager-value>'
  nosuperuser
  nocreatedb
  nocreaterole
  noreplication
  nobypassrls;

grant gloam_api to gloam_runtime;
```

Set `GLOAM_DATABASE_URL` to the `gloam_runtime` login. At startup the API queries PostgreSQL itself and refuses roles that are superusers, bypass row-level security, or are not members of `gloam_api`. Do not grant `gloam_runtime` ownership of the database or private schema.

The capability role can read only `id` and `user_id` from `auth.sessions`. It can read organization metadata, create/update verification requests, and insert public verification results/events. It cannot delete product records or read private Supabase session columns.

The current RLS policies make `gloam_api` a privilege boundary; they do not
derive tenant context inside PostgreSQL. The one-organization pilot therefore
relies on authenticated membership plus organization-scoped repository queries
for tenant isolation. Add transaction-local tenant context and row predicates
before enabling more than one organization.

Production startup requires HTTPS `GLOAM_WEB_ORIGIN`,
`GLOAM_HOLDER_BASE_URL`, and `SUPABASE_URL`. There are no production localhost
fallbacks. The web runtime likewise requires HTTPS public API, holder, and
Supabase endpoints, uses Secure Supabase cookies, and emits HSTS only in
production.
