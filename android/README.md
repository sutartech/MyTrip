# MyTrip Android — Trusted Web Activity

Production identity: com.sutartech.mytrip. Website: https://mytrip.sutartech.com/.
Bubblewrap 1.28.1; target Android API 36; minimum API 24. Existing web app, backend and data are unchanged.
The GitHub workflow produces a debug-signed test APK with a deliberately distinct package (com.sutartech.mytrip.preview). It may show a browser address bar because the test certificate is not authorized by the website. Do not authorize the CI debug key, upload this APK to Play, or treat it as a production build. Debug signing may change between builds: uninstall the prior preview if Android reports a signature conflict.

## Test without paying Google Play
Open Actions > MyTrip Android preview > the successful run > Artifacts > MyTrip-Android-Preview. Unzip on your device and install the APK from a trusted file manager. Test existing login, trips, expenses, camera/receipts, OTP, sharing, back navigation, offline/reconnect and mobile printing. No new database is required. Do not use live financial records for destructive testing.

## Production build on your own computer
Install Node.js 22, JDK 17 and Android command-line SDK. Install Bubblewrap:
    npm install -g @bubblewrap/cli@1.28.1
    bubblewrap doctor

Copy android/twa-manifest.json into a NEW local working directory outside the public Git repository. Create and retain your own upload key in that directory:
    keytool -genkeypair -v -keystore mytrip-upload.jks -alias mytrip-upload -keyalg RSA -keysize 2048 -validity 10000
Do not share the key or password, and keep encrypted backups. If you already own a production key, reuse it instead.
    bubblewrap update --skipVersionUpgrade
    bubblewrap build
The signed APK and app bundle are generated locally. Verify target SDK 36 before Play submission. Never commit credentials, keystores or private signing files.

## Digital Asset Links
Obtain the SHA-256 fingerprint of YOUR signing certificate (keytool -list -v -keystore mytrip-upload.jks -alias mytrip-upload). For Google Play distribution use the Play App Signing certificate SHA-256 shown in Play Console > App integrity, not just the upload key. For a locally signed production APK, the actual local certificate must also be authorized if you want fullscreen operation.
Generate the association with:
    node android/create-assetlinks.mjs SHA256_FINGERPRINT
Publish the generated JSON at https://mytrip.sutartech.com/.well-known/assetlinks.json (HTTP 200, application/json, no redirect). Add a second fingerprint only if you intentionally authorize a second certificate. Do not publish a dummy fingerprint or authorize a disposable CI key. Verify the association before claiming verified TWA or Android App Links support. The current website is not changed by this setup.

## Release gates
Before publishing: real-device tests, verified Digital Asset Links, supported contact address (privacy.html currently has a placeholder), truthful Play Data Safety disclosure, applicable account deletion paths, authorized customer isolation and backend security testing. No billing is enabled in this initial wrapper. Never upload a debug APK to Google Play. Use the signed production AAB and increase version code for subsequent Android binaries. Web updates normally do not need a new AAB unless Android configuration changes.
