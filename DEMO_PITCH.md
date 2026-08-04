# Gloam Demo Pitch

## One-Line Pitch

Gloam lets proptech and tenant-screening teams verify that a renter meets a
monthly income threshold without collecting payslips, bank statements, or raw
salary history.

## Two-Minute Video Script

1. Rental screening often collects sensitive documents to answer one binary
   question: does this renter meet the income requirement?
2. Ana wants to rent a R$2,000 apartment. The property platform requires
   `monthly income >= R$6,000`.
3. An employer or payroll issuer signs Ana's synthetic R$8,500 income
   attestation. It does not generate her proof or publish the source value.
4. Ana generates a request-scoped threshold proof. Her raw income stays private.
5. The verifier checks the public claim and sees `Proof verified`,
   `income >= R$6,000`, `REDACTED`, `NOT COLLECTED`, validity, and issuer ID.
6. Contract V1.1 creates a different claim key for every request, validates the
   signed credential type and validity, and blocks replay of that request.
7. Today the buyer flow is green in mock mode and the real ZK Contract V1.1 path
   passed on localnet on 2026-07-15. Preprod and Lace are not claimed live.

## What To Show

- Start on the landing page and frame the buyer as proptech or tenant screening.
- Open `/demo` and keep the visible `demo - mock` label in frame.
- Issue Ana's R$8,500 synthetic attestation.
- Generate the R$6,000 request proof and copy its public claim key.
- Check the claim as the verifier and point to `REDACTED`, `NOT COLLECTED`, and
  `Valid until`.
- End on the repository and mention Contract V1.1 tests plus real localnet E2E.
- Use `DEMO_QA.md` as the tracked QA handoff before publishing the recording.

## Claims To Use

- "This demo shows the private proof-of-income workflow for a proptech buyer."
- "The verifier receives the proven threshold and request metadata, not raw
  income or source documents."
- "The request-scoped Compact contract, issuer signing path, typed read client,
  and localnet E2E are implemented."
- "Contract V1.1 localnet passed on 2026-07-15 after a clean reset and deploy."
- "Preprod and Lace remain blocked until public deploy, proof, and read are
  verified."

## Claims To Avoid

- "Production ready."
- "Testnet live" or "Lace live."
- "The verifier sees only a yes/no result."
- "The verifier never knows the issuer."
- "FCRA compliant" or "legally sufficient proof of income."

## Application Block

- One-liner: Gloam lets proptech teams verify `monthly income >= threshold`
  without collecting raw salary records.
- Initial customer: an invited proptech, tenant-screening, or rental-platform
  operator that currently reviews payslips or bank statements.
- Real today: Contract V1.1, request-scoped claims, issuer API, typed read client,
  tested mock demo, reproducible localnet deploy, and real ZK E2E.
- Not complete: authenticated verifier requests, Postgres persistence, holder
  share links, complete API-led verification, and public preprod/Lace proof.
- Next gate: MVP Sprint 2 adds the invited verifier portal and persisted request
  lifecycle without moving private income or attestations into the database.
