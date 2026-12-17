# Testing activity — 4.100.59 / backend 4.34.0

The Administrator opens **Administration & statistics → Testing activity** on the account page, or **Account tools → Testing activity** inside a trip. The same report is available at `/testing-manager/` after individual MyTrip sign-in.

## Access
The owner loads **Manage testers & coordinator access**, selects an existing active traveller account and enables Tester and/or Coordinator. No accounts are enabled automatically. A coordinator can read the testing report, export it and update tester notes; server-side checks reject account management, roster access and enrolment changes by coordinators. Existing trip permissions are unchanged. For a coordinator who should not see trips, create a dedicated individual account using Traveller profiles and leave it unassigned to trips (and disable trip creation through the existing account controls).

Enrolled testers must sign in through the main app with their own account and accept the optional activity notice. Anonymous demo, legacy shared-password and Quick Expense shortcut sessions are not attributed to individuals. To test demo features under a named identity would require a separate explicit test-mode sign-in; this release does not claim to identify anonymous testers.

## Measurements
The 14-day grid and details show account, IST day, first/last recorded activity, approximate active minutes, sessions and feature names. The first/last times describe recorded foreground activity, not a guaranteed launch/exit time. No expense values, descriptions, receipts, passwords or location enter testing records.

The client counts only focused/visible time with recent interaction, with a 120-second idle cutoff and a bounded elapsed-time tick. It sends cumulative session/day snapshots in the background about once a minute. Retries use the same session key and never add the same cumulative time twice. The local outbox holds at most 60 samples for up to seven days and contains no login credentials. The server requires a valid expiring MyTrip account session, enrolment and recorded consent on every ingest. It validates dates/features and bounds time by the session interval. These remain client-reported estimates, not tamper-proof proof of testing or Play opt-in.

## Deployment
Keep the full original backend backup private. The upgrade preserves the existing Code.gs, updates its version to 4.34.0 and adds one router hook for `testing*` actions plus `server/testing-activity.gs`. Save the combined backend, run `setupTestingActivity` from the owner editor to initialise four private registers and daily retention maintenance, then edit the existing web-app deployment to a new version. Preserve its existing URL and authentication settings. No administrator password is reset.

`server/` is excluded from Cloudflare static asset uploads using `.assetsignore`. Do not serve the full Code.gs as a website file. The manager page and two auxiliary assets are lazy loaded; the opening document has no new blocking request. Deploy the frontend after the upgraded backend is active.

Detailed sessions, notes and coordinator audit entries are removed after 90 days by daily maintenance, with another cleanup check on testing requests. The account access/consent register remains until the owner changes it. The report clearly distinguishes missing activity from confirmed absence.

## Validation
Nine focused regressions cover authentication, consent, delegation/revocation, idempotent cumulative updates, invalid samples, idle/background exclusions and credential-free outbox storage. Chromium checks cover login and report layouts at 320, 390, 768 and 1440 pixels, including untrusted note text rendering as text.
