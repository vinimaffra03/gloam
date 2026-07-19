do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'gloam_api') then
    create role gloam_api
      nologin
      nosuperuser
      nocreatedb
      nocreaterole
      noreplication
      nobypassrls;
  else
    alter role gloam_api
      nologin
      nosuperuser
      nocreatedb
      nocreaterole
      noreplication
      nobypassrls;
  end if;
end
$$;

-- Local-only legacy results without observation provenance are made retryable.
delete from gloam_private.verification_events event
where event.event_type = 'verified'
  and exists (
    select 1
    from gloam_private.verification_results result
    where result.request_id = event.request_id
      and (
        result.observed_network is null
        or result.observed_contract_address is null
        or result.observed_at is null
      )
  );

update gloam_private.verification_requests request
set status = 'pending', verified_at = null, updated_at = now()
where request.status = 'verified'
  and exists (
    select 1
    from gloam_private.verification_results result
    where result.request_id = request.id
      and (
        result.observed_network is null
        or result.observed_contract_address is null
        or result.observed_at is null
      )
  );

delete from gloam_private.verification_results
where observed_network is null
  or observed_contract_address is null
  or observed_at is null;

alter table gloam_private.verification_results
  alter column observed_network set not null,
  alter column observed_contract_address set not null,
  alter column observed_at set not null;

alter table gloam_private.organizations force row level security;
alter table gloam_private.organization_members force row level security;
alter table gloam_private.verification_requests force row level security;
alter table gloam_private.verification_results force row level security;
alter table gloam_private.verification_events force row level security;

drop policy if exists gloam_api_read_organizations
  on gloam_private.organizations;
create policy gloam_api_read_organizations
  on gloam_private.organizations
  for select
  to gloam_api
  using (true);

drop policy if exists gloam_api_read_organization_members
  on gloam_private.organization_members;
create policy gloam_api_read_organization_members
  on gloam_private.organization_members
  for select
  to gloam_api
  using (true);

drop policy if exists gloam_api_read_verification_requests
  on gloam_private.verification_requests;
create policy gloam_api_read_verification_requests
  on gloam_private.verification_requests
  for select
  to gloam_api
  using (true);

drop policy if exists gloam_api_create_verification_requests
  on gloam_private.verification_requests;
create policy gloam_api_create_verification_requests
  on gloam_private.verification_requests
  for insert
  to gloam_api
  with check (true);

drop policy if exists gloam_api_update_verification_requests
  on gloam_private.verification_requests;
create policy gloam_api_update_verification_requests
  on gloam_private.verification_requests
  for update
  to gloam_api
  using (true)
  with check (true);

drop policy if exists gloam_api_read_verification_results
  on gloam_private.verification_results;
create policy gloam_api_read_verification_results
  on gloam_private.verification_results
  for select
  to gloam_api
  using (true);

drop policy if exists gloam_api_create_verification_results
  on gloam_private.verification_results;
create policy gloam_api_create_verification_results
  on gloam_private.verification_results
  for insert
  to gloam_api
  with check (true);

drop policy if exists gloam_api_create_verification_events
  on gloam_private.verification_events;
create policy gloam_api_create_verification_events
  on gloam_private.verification_events
  for insert
  to gloam_api
  with check (true);

revoke all on schema gloam_private from gloam_api;
revoke all on all tables in schema gloam_private from gloam_api;
revoke all on all sequences in schema gloam_private from gloam_api;

grant usage on schema gloam_private to gloam_api;
grant select on gloam_private.organizations to gloam_api;
grant select on gloam_private.organization_members to gloam_api;
grant select, insert, update on gloam_private.verification_requests to gloam_api;
grant select, insert on gloam_private.verification_results to gloam_api;
grant insert on gloam_private.verification_events to gloam_api;
grant usage, select on sequence gloam_private.verification_events_id_seq to gloam_api;

grant usage on schema auth to gloam_api;
revoke all on auth.sessions from gloam_api;
grant select (id, user_id) on auth.sessions to gloam_api;
