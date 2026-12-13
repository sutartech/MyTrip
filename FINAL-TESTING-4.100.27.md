# MyTrip Final Testing Edition 4.100.27

Baseline: 041f8248b0efe218ec24792449538b0ee33c3339 (workflow #172, 126 tests passed).

Scope: frontend usability, draft-aware form dismissal, idle warning, responsive rendering, onboarding, accessible mobile controls and aligned cache/release identifiers. No Apps Script or financial formula changes.

## Acceptance before production
- Test on physical Android devices in portrait/landscape and on desktop; check text size, contrast, wrapping and keyboard behavior.
- Open demo without credentials; use a disposable authenticated test trip for live writes.
- Add a backdated expense, edit it, scan/attach a receipt, verify newest-entry order, and verify sharing and settlement totals against the backend.
- Verify offline queues, repeat submissions, permissions, signed-out behavior, account deletion and feedback delivery. Never clear device storage with pending changes.
- Verify printing/sharing, cold and warm startup times, closed testing engagement and the Android package installed from Google Play.
- Backend session-token migration and server-side authorization/idempotency testing remain production gates. Base64 session encoding is not encryption. Do not change the authentication contract in a visual-only release.

Freeze feature development after acceptance; use tester feedback for targeted fixes. Rollback reference: the baseline commit above. Automated tests do not certify physical-device layout or the deployed external Apps Script backend.
