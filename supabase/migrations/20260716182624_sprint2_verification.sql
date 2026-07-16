create schema if not exists gloam_private;

revoke all on schema gloam_private from public, anon, authenticated;
alter default privileges in schema gloam_private revoke all on tables from public, anon, authenticated;
alter default privileges in schema gloam_private revoke all on sequences from public, anon, authenticated;
alter default privileges in schema gloam_private revoke all on functions from public, anon, authenticated;

create table gloam_private.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  created_at timestamptz not null default now()
);

create table gloam_private.organization_members (
  organization_id uuid not null references gloam_private.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'operator' check (role = 'operator'),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index organization_members_user_id_idx
  on gloam_private.organization_members (user_id);

create table gloam_private.verification_requests (
  id uuid primary key,
  organization_id uuid not null references gloam_private.organizations(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict,
  credential_type smallint not null default 1 check (credential_type = 1),
  threshold_minor numeric(20, 0) not null
    check (
      threshold_minor = trunc(threshold_minor)
      and threshold_minor > 0
      and threshold_minor <= 18446744073709551615
    ),
  request_scope bytea not null unique check (octet_length(request_scope) = 32),
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  claim_key bytea null check (claim_key is null or octet_length(claim_key) = 32),
  provider_id numeric(5, 0) not null default 1
    check (provider_id = trunc(provider_id) and provider_id between 0 and 65535),
  valid_until numeric(20, 0) not null
    check (
      valid_until = trunc(valid_until)
      and valid_until > 0
      and valid_until <= 18446744073709551615
    ),
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'expired', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz null,
  verified_at timestamptz null,
  unique (id, organization_id)
);

create unique index verification_requests_claim_key_unique_idx
  on gloam_private.verification_requests (claim_key)
  where claim_key is not null;

create index verification_requests_organization_created_idx
  on gloam_private.verification_requests (organization_id, created_at desc);

create index verification_requests_pending_expiry_idx
  on gloam_private.verification_requests (organization_id, valid_until)
  where status = 'pending';

create table gloam_private.verification_results (
  request_id uuid primary key,
  organization_id uuid not null,
  claim_key bytea not null check (octet_length(claim_key) = 32),
  threshold_minor numeric(20, 0) not null
    check (
      threshold_minor = trunc(threshold_minor)
      and threshold_minor > 0
      and threshold_minor <= 18446744073709551615
    ),
  credential_type smallint not null check (credential_type = 1),
  provider_id numeric(5, 0) not null
    check (provider_id = trunc(provider_id) and provider_id between 0 and 65535),
  valid_until numeric(20, 0) not null
    check (
      valid_until = trunc(valid_until)
      and valid_until > 0
      and valid_until <= 18446744073709551615
    ),
  verified_at timestamptz not null default now(),
  foreign key (request_id, organization_id)
    references gloam_private.verification_requests(id, organization_id)
    on delete cascade
);

create table gloam_private.verification_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references gloam_private.organizations(id) on delete cascade,
  request_id uuid not null,
  actor_user_id uuid null references auth.users(id) on delete set null,
  event_type text not null
    check (event_type in ('created', 'expired', 'revoked', 'claim_key_bound')),
  created_at timestamptz not null default now(),
  foreign key (request_id, organization_id)
    references gloam_private.verification_requests(id, organization_id)
    on delete cascade
);

create index verification_events_request_created_idx
  on gloam_private.verification_events (request_id, created_at);

alter table gloam_private.organizations enable row level security;
alter table gloam_private.organization_members enable row level security;
alter table gloam_private.verification_requests enable row level security;
alter table gloam_private.verification_results enable row level security;
alter table gloam_private.verification_events enable row level security;

revoke all on all tables in schema gloam_private from public, anon, authenticated;
revoke all on all sequences in schema gloam_private from public, anon, authenticated;
