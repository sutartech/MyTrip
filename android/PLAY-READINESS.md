# MyTrip Google Play release readiness (12 December 2026)

Status: internal testing operational; public release NOT approved by this checklist.

## Verified / implemented
- Package com.sutartech.mytrip; TWA domain and three supplied signing fingerprints configured.
- Owner-bound, session-scoped trip snapshots; legacy persistent trip caches removed. Sign-out clears trip snapshots, in-memory profile photos and thumbnail cache.
- Repair preserves offline queue; verify queue integrity with test entries.
- Privacy and account deletion request pages linked on login and mobile More menu; email request intake is not automatic deletion.

## Release blockers — resolve before inviting external testers with personal data
- Support addresses configured and reported working by owner; policy and public deletion request page now use privacy@sutartech.com and mytrip@sutartech.com. Review actual backend data lifecycle, storage, retention periods and security before production.
- Account deletion: the frontend has an admin duplicate-traveller deletion operation; it is not evidence of a complete user-request deletion process. In-app and external email request paths now exist; establish identity verification, actual deletion of associated data and justified retention disclosure. Do not claim compliance before end-to-end testing. Never request passwords or OTPs by email.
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

## User-generated content readiness
- Community guidelines and contextual email-draft reporting added to photo, experience, traveller and general help screens.
- Existing administrator removal controls remain available. No server-side reporting queue, individual blocking, or mandatory terms acceptance has been implemented.
- Before public release: implement and test in-app report submission and moderation, appropriate user/content blocking, mandatory acceptance before creating or uploading user content, and a documented response procedure. Do not declare unimplemented safety capabilities in Play Console.
- Official policy: https://support.google.com/googleplay/android-developer/answer/9876937

## Closed tester onboarding
- Administrator control centre: Closed testing trip creates or opens MyTrip – Closed Testing 2026. Editable defaults: 45 days, fictional destination, INR 50,000 sample budget. Administrator enters credentials locally; no trip is created automatically by a frontend deployment.
- Generate a trip-specific Editor invitation, share privately with eligible Play testers; each requests a new account with their own password and accepts guidelines. Approve individually. Existing users can sign in normally.
- Backend invitation, expiry, duplicate handling, approval, cross-trip authorization and actual registration require real-account testing. Frontend acceptance is not server-enforced consent.
- Do not share global admin credentials, shared trip passwords or actual personal records. Disable invitation after onboarding.

- v4.100.11: prominently exposes invitation registration, no-login demo and email feedback before sign-in. Demo feedback prepares an email instead of falsely claiming server submission. Signed-in Help & Feedback retains the existing backend workflow. The tester must send the email; no unauthenticated backend write endpoint has been added.

- v4.100.11: five-star rating without default, optional comment, direct email draft launch and Google Play private feedback link. No automatic delivery or public review submission.

- v4.100.11: demo hub and every demo feature display a visible feedback shortcut, with an additional button after the feature content. Feedback automatically suggests the current feature, allows changing it, and includes the selected category in the email. No sign-in or backend change is needed. Users still must send the email themselves.
