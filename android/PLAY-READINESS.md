# MyTrip Google Play release readiness (12 December 2026)

Status: internal testing operational; public release NOT approved by this checklist.

## Verified / implemented
- Package com.sutartech.mytrip; TWA domain and three supplied signing fingerprints configured.
- Owner-bound, session-scoped trip snapshots; legacy persistent trip caches removed. Sign-out clears trip snapshots, in-memory profile photos and thumbnail cache.
- Repair preserves offline queue; verify queue integrity with test entries.
- Privacy page linked on login and mobile More menu.

## Release blockers — resolve before inviting external testers with personal data
- Public privacy policy contains a placeholder support email. Confirm a monitored business mailbox. Review the actual backend and data lifecycle before publishing policy changes. Existing password hashing, private Drive sharing, retention and deletion claims have not been verified.
- Account deletion: the frontend has an admin duplicate-traveller deletion operation; it is not evidence of a complete user-request deletion process. Provide an in-app and external request path, verified identity, deletion of associated data and justified retention disclosure. Do not claim compliance before end-to-end testing. Never request passwords or OTPs by email.
- Backend Apps Script source is not present in this repository. Review authentication, authorization per trip and record, shared access, Drive permissions, token expiration/revocation, rate limits, audit logs, backup and deletion. Run negative tests using two independent test accounts, never real customer data.
- Data Safety: inventory email, phone, identifiers, photos/receipts, notes, expenses, device/browser/timezone/language/screen/session audit metadata, optional feedback, map/weather providers and offline storage. Determine actual collection/sharing/purpose/retention/encryption with backend evidence; no speculative form answers.
- Remaining real-device checks: bottom navigation, weak connection, desktop/mobile sync. Session-scoped offline snapshots may be lost if Android destroys the browser session; do not promise fully offline sign-in.
- Verify support mailbox, privacy URL, external deletion URL, app access instructions for reviewer, content rating, target audience, ads declaration, store listing, test data and Play Console requirements.
- For new personal developer accounts, closed test requires at least 12 opted-in testers continuously for 14 days before applying for production access. Internal testing does not count.

Official references:
- https://support.google.com/googleplay/android-developer/answer/10144311
- https://support.google.com/googleplay/android-developer/answer/13327111
- https://support.google.com/googleplay/android-developer/answer/14151465
- https://support.google.com/googleplay/android-developer/answer/9859455
