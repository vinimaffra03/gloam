alter table gloam_private.verification_events
  drop constraint if exists verification_events_event_type_check;

alter table gloam_private.verification_events
  add constraint verification_events_event_type_check
  check (event_type in ('created', 'expired', 'revoked', 'claim_key_bound', 'verified'));
