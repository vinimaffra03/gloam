# Gloam Demo Pitch

## One-Line Pitch

Gloam lets rental and credit platforms verify that a renter meets an income
threshold without collecting payslips, bank statements or raw salary history.

## Two-Minute Video Script

1. Problem: rental screening often asks for sensitive documents just to answer
   one question: does this renter meet the income requirement?
2. Scenario: Ana wants to rent a R$2,000 apartment. The platform requires
   `income >= R$6,000`.
3. Issuer: an employer or payroll provider signs Ana's income privately.
4. Holder: Ana generates a proof for the threshold.
5. Verifier: the rental platform sees `income >= R$6,000`, plus redacted raw
   income and no collected source document.
6. Privacy: the verifier gets the eligibility result, not Ana's payslip, bank
   statement or salary history.
7. Midnight angle: programmable selective disclosure makes the threshold public
   while keeping the underlying record private.
8. Close: today this is a green mock demo for recording, with contract
   semantics mirrored in tests. The real ZK localnet gate is also green on the
   development machine after reset/deploy. Preprod/Lace should not be claimed
   live until public sync, deploy and read verification succeed.

## What To Show

- Start on the landing page and say the product is private proof-of-income.
- Open `/demo`.
- Issue Ana's income attestation with R$8,500.
- Generate proof for R$6,000.
- Verify the proof and point at `REDACTED` and `NOT COLLECTED`.
- Mention that replay, below-threshold and missing-attestation cases are
  blocked by the demo semantics.
- Use `DEMO_QA.md` as the tracked QA handoff before recording or sharing.

## Claims To Use

- "The demo shows the buyer workflow for proptech or tenant screening."
- "The verifier learns the threshold result, not the raw income or document."
- "The mock mode mirrors the observable contract semantics and is covered by
  tests."
- "The Compact contract and issuer attestation logic exist."
- "The localnet E2E gate passed on the development machine on 2026-07-11 after
  reset/deploy; typed verifier read returned the proven threshold."

## Claims To Avoid

- "Production ready."
- "Testnet live."
- "Verifier never knows issuer."
- "FCRA compliant" or "legally sufficient proof of income."

## Form / Application Block

- One-liner: Gloam lets rental and credit platforms verify `income >=
  threshold` without collecting payslips, bank statements or salary history.
- Initial customer: proptech, tenant-screening platform, rental platform or
  fintech verifier that only needs an eligibility predicate.
- Real today: Compact contract, issuer attestation circuit, Nest issuer API,
  Next.js demo, mock buyer flow, localnet reset/deploy tooling, and localnet
  E2E proof/read gate.
- Blocked today: public preprod deploy/read and Lace live claim; `testnet:balance`
  currently exits through the heap guard before wallet sync completes.
- Next technical gates: funded preprod wallet sync, public preprod deploy,
  browser/Lace proof generation, verifier read against the public contract, and
  recorded demo with the mode clearly labeled.
