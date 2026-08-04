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
