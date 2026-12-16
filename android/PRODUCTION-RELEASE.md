# MyTrip Android production release

This is the production TWA project, not the preview package. Package ID: com.sutartech.mytrip; origin: https://mytrip.sutartech.com/. Web application and backend remain shared. This is not a standalone native rewrite or a guarantee of offline access to all functions.

## Build and ownership
GitHub Actions > MyTrip Android production candidate creates an Android Studio project archive, an unsigned APK and an unsigned AAB. No private key is generated or stored in GitHub. The unsigned files are not installable or Play-ready. Extract the source archive locally. Open it as a Gradle project in Android Studio (JDK 17, Android API 36); use Build > Generate Signed Bundle / APK. Create an upload keystore you control or reuse your existing upload key. Keep encrypted backups. Never send passwords or private keys in chat or commit them. Alternatively use the Bubblewrap instructions in android/README.md. Keep version codes increasing for subsequent releases.

## Native integration
The production manifest includes the Quick Expense launcher shortcut. The shortcut opens the existing same-origin Quick Expense page; access still depends on the app's saved link and permissions. TWA fullscreen and verified links require the actual signing certificate SHA-256 association; do not authorize a debug certificate. Once Play App Signing is enabled, use its app signing certificate fingerprint (not only the upload certificate). Publish assetlinks.json at /.well-known/assetlinks.json, verify HTTP 200 and content type, then test on a real phone.

## Mandatory release gates
- Real-device testing of login, multi-user roles, trips, expense and settlement math, receipts, photo uploads, sharing, back navigation, offline/reconnect and accessibility.
- Verify backend authorization and tenant isolation using distinct accounts; do not advertise unrestricted public signup until it is supported and validated.
- Audit data handling including OCR, browser storage, third-party services, account deletion and retention. Replace placeholder contact with an actual monitored address. Review Data Safety answers based on verified behavior, not a template.
- Prepare real app screenshots, Play listing, support contact, privacy policy and applicable account deletion URL.
- Complete Play Console identity verification, testing requirements and Play review. A generated AAB is not a published application.
- Obtain applicable authorization before commercial operation. No payment or subscriptions added by this change.

Preview workflow remains separate and uses a different package. Do not use it for public distribution.

## Launch update 1.0.2 (candidate version code 3)
The wrapper launches `https://mytrip.sutartech.com/?source=android` directly and removes the former 300 ms splash fade. Browser Helper already starts the browser before the activity enter animation finishes by default; there is no extra artificial launch timer to remove. Cold browser startup, origin verification and the first document still take time. This change does not guarantee instant launch and has not been timed on a physical phone.

These native settings only change after installing a newly signed Android build; refreshing the website cannot update the installed wrapper. Use the same application ID and existing upload key/Play App Signing identity. Before uploading, compare version code 3 with the highest code in every Play track and choose a higher unused code if needed. The signed workflow defaults now match this candidate instead of reverting to version 1.

Test on the same phone: record five launches after force-stopping both MyTrip and the browser (cold), then five normal reopenings (warm). Measure tap-to-first-usable-screen, and separately note how long the native logo stays visible. Compare medians against the installed previous version on the same connection. Check normal login and the Quick Expense shortcut as well. Do not clear app data or uninstall the existing app to test an upgrade.
