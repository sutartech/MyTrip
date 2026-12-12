# Build signed MyTrip Android packages without Android Studio

The signed-release workflow runs only on main. On changes to the workflow it tests signing with a disposable key and does not publish a test-signed production bundle. To build a real release use manual dispatch, select release, and provide your own upload key. No signing keys are committed. Only signed files, public certificate and checksums are released. The unsigned and preview workflows remain separate.

## One-time local Mac setup
Use a free JDK 17 (not Android Studio). Open Terminal and check `keytool -help`. If Java is missing, install Temurin 17 from https://adoptium.net/temurin/releases/?version=17 and reopen Terminal. Keep the key outside every Git repository and cloud-synced public folder. If you already created an upload key for this app, reuse it; do not replace it.

```sh
mkdir -p "$HOME/MyTrip-Signing"
chmod 700 "$HOME/MyTrip-Signing"
cd "$HOME/MyTrip-Signing"
keytool -genkeypair -v -keystore mytrip-upload.p12 -storetype PKCS12 -alias mytrip-upload -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=SutarTech MyTrip"
```

Choose a strong unique password and retain it in a password manager. Back up the encrypted keystore securely. Do not send passwords or key files to chat, email, issues or commits. If a key already exists at that path stop and reuse it.

## GitHub Actions secrets
Open https://github.com/sutartech/MyTrip/settings/secrets/actions and create three repository secrets. Only grant write access to trusted maintainers; repository collaborators with write access can alter workflows that access secrets. Restrict main branch changes where feasible. Use only trusted workflow runs.

1. MYTRIP_UPLOAD_KEY_BASE64: run `base64 -i "$HOME/MyTrip-Signing/mytrip-upload.p12" | tr -d '\n' | pbcopy` on macOS, paste into the secret value field, then clear the clipboard.
2. MYTRIP_UPLOAD_PASSWORD: the keystore password. The PKCS12 key uses the same password.
3. MYTRIP_UPLOAD_SHA256: the SHA-256 certificate fingerprint (colon-separated or plain hex), obtained with `keytool -list -v -keystore "$HOME/MyTrip-Signing/mytrip-upload.p12" -alias mytrip-upload`. Copy only the SHA256 value. It is public information, not the key.

## Build
Open Actions > MyTrip Android signed release > Run workflow. Select main, mode release, version code 1 and version name 1.0.0 for the first upload (or a higher unused version code if already uploaded). Download MyTrip-SIGNED-RELEASE from a successful run. Upload MyTrip-signed.aab to Play Console internal testing. The signed APK is for local installation; Play signs its distributed APK with its own app signing key. Do not upload the preview or unsigned candidate. Do not authorize a disposable test signing key.

In Play Console use Google-managed Play App Signing unless you have a specific need to provide your own app signing key. Once available, obtain the PUBLIC SHA-256 of the Play app signing certificate, not the upload certificate, and use it for Digital Asset Links. See android/PRODUCTION-RELEASE.md. A signed AAB is not approval to publish; real-device testing and privacy compliance remain necessary.
