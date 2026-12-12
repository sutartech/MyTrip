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
