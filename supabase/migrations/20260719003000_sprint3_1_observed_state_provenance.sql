alter table gloam_private.verification_results
  add column observed_network text null,
  add column observed_contract_address text null,
  add column observed_at timestamptz null;

alter table gloam_private.verification_results
  add constraint verification_results_observed_state_all_or_none_check
  check (
    num_nonnulls(observed_network, observed_contract_address, observed_at) = 0
    or
    (
      num_nonnulls(observed_network, observed_contract_address, observed_at) = 3
      and
      length(btrim(observed_network)) > 0
      and length(btrim(observed_contract_address)) > 0
      and observed_at is not null
    )
  );

comment on column gloam_private.verification_results.observed_network is
  'Network on which contract state was observed; this is not a block-finality assertion.';
comment on column gloam_private.verification_results.observed_contract_address is
  'Contract address whose state was observed during verification.';
comment on column gloam_private.verification_results.observed_at is
  'Application time when queryContractState returned the observed state; not a chain block time.';
