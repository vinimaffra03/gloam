# Sprint 2 Browser QA

## Status

**Green on 2026-07-16.** All four Playwright tests passed in one serial run against a reset local Supabase stack, the NestJS API, and the Next.js application.

The run covered invitation-only login, real Mailpit magic links, request lifecycle, desktop/mobile rendering, keyboard activation, privacy copy, runtime errors, and document overflow.

## Environment

| Service | Default URL |
|---|---|
| Web | `http://127.0.0.1:3113` |
| API | `http://127.0.0.1:3001` |
| Supabase API | `http://127.0.0.1:44321` |
| Mailpit | `http://127.0.0.1:44324` |

The database must be reset and the `operator@gloam.local` pilot user seeded before Playwright starts. The suite is deliberately serial because desktop and mobile both mutate the same pilot organization. The bootstrap project follows one Mailpit magic link and stores its local browser state for both viewport projects, avoiding local email-rate-limit coupling. Retries are disabled so a failed mutation is never silently replayed.

## Browser Gates

| Gate | Project | Current status |
|---|---|---|
| Unknown email receives generic response and no session | Bootstrap desktop Chromium | Green |
| Operator magic link is retrieved through Mailpit API | Bootstrap desktop Chromium | Green |
| Fresh pilot organization has an empty dashboard | Bootstrap desktop Chromium | Green |
| Create, detail, list and revoke R$6,000 request | Desktop Chromium | Green |
| Create, detail, list and revoke R$6,000 request | Mobile Chromium | Green |
| Sign-out returns to protected login boundary | Mobile Chromium, after all mutations | Green |
| No horizontal overflow or Next.js error overlay | All projects | Green |
| No unexpected console errors or failed app requests | All projects | Green |
| Core commands are keyboard-activatable | All projects | Green |

## Assertions

- Magic-link auth uses the newest Mailpit message sent to `operator@gloam.local`; no OTP, token or session is hardcoded.
- Generated request IDs and dates are discovered from navigation and rendered content, not fixtures.
- The detail view exposes request metadata and the privacy labels `REDACTED` and `NOT COLLECTED`.
- The verifier sees the R$6,000 threshold and lifecycle status, never the sandbox income.
- Unknown-email copy remains generic and direct navigation to `/verifier` returns to `/login`.
- Desktop and Pixel 7 viewports have no document-level horizontal overflow.
- Framework overlays, page exceptions, console errors and failed requests to the web, API or Supabase origins fail the test.

## Execution

Run the complete reset, seed, server and browser harness with:

```powershell
corepack pnpm@9.12.3 supabase:e2e
```

Optional external-server overrides are `GLOAM_E2E_WEB_URL`, `GLOAM_E2E_API_URL`, `GLOAM_E2E_SUPABASE_URL`, `GLOAM_E2E_MAILPIT_URL`, `GLOAM_E2E_WEB_COMMAND` and `GLOAM_E2E_API_COMMAND`.

## Evidence

- Date: 2026-07-16.
- Database: migration replay and idempotent pilot seed passed.
- Browser result: 4/4 tests passed in Chromium across bootstrap, desktop, and Pixel 7 projects.
- Screenshots: `e2e/.artifacts/screenshots/verifier-detail-desktop-chromium.png` and `verifier-detail-mobile-chromium.png`.
- Runtime: no unexpected console errors, page exceptions, failed app requests, Next.js overlays, or horizontal overflow.
- Accessibility exercised: semantic labels/landmarks, live status, keyboard activation, dialog confirmation, and mobile viewport. This is not a substitute for an external accessibility audit.

Remaining scope is explicit: `/prove`, product wallet/proof submission, API-owned chain confirmation, hosted Supabase, and preprod/Lace are not validated by this report.
