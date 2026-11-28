# REZA MANAGEMENT SYSTEM (RMS) — Production Deployment Documentation

## 1. System Topology
```
[RMS Web Client (React + Vite)] ──┐
                                  ├──▶ [Shared RMS Express API (/api/*)] ──▶ [Shared Relational DB]
[RMS Native Android (Kotlin)]  ───┘                                       └──▶ [Gemini AI Server-Side]
```

## 2. Environment Variables (`.env`)
Copy `.env.example` to `.env` (never commit real secrets to source control):
- `PORT=3000`
- `GEMINI_API_KEY` — Required for the server-side AI Assistant (`@google/genai`). Never placed in client code.
- `RMS_ENCRYPTION_KEY` — 32+ character secret key for AES-256-GCM encryption of salaries, bank details, tax IDs, and 2FA secrets.
- `RMS_ADMIN_PASSCODE` — Optional environment passcode override for Super Admin login.
- `POSTGRES_URL` — Required when deploying with PostgreSQL (`prisma/schema.prisma`).
- `APP_URL` — Public HTTPS origin of your RMS deployment.

## 3. Shared Backend & Web Application Deployment
```bash
npm install
npm run build
npm start
```
- Serves the compiled React SPA and all `/api/*` endpoints from port `3000` (`0.0.0.0`).
- Place behind Nginx, Cloudflare, or Google Cloud Run with HTTPS/TLS termination.
- Verify deployment health at `GET https://your-domain.com/api/health`.

## 4. Native Android Application Build & Release (`RMS-ANDROID-STUDIO-PROJECT.zip`)
1. Unzip `RMS-ANDROID-STUDIO-PROJECT.zip` to a local workspace.
2. Open the extracted folder in **Android Studio Ladybug (2024.2+)** with **JDK 17** and **Android SDK 35**.
3. Set `RMS_DEFAULT_API_BASE_URL` in `gradle.properties` to your live HTTPS RMS API URL (must end with `/api/`, e.g. `https://rms.yourdomain.com/api/`).
4. Sync Gradle (`Gradle 8.10.2`, `AGP 8.7.3`, `Kotlin 2.0.21`).
5. Build Debug APK: `./gradlew assembleDebug` → rename `app/build/outputs/apk/debug/app-debug.apk` to `RMS-ANDROID.apk` for internal QA.
6. Build Signed Release APK/AAB: Configure your release keystore via **Build → Generate Signed App Bundle / APK** in Android Studio.
7. Optional Push Notifications: Add your Firebase project's `google-services.json` inside `android/app/` if enabling Firebase Cloud Messaging (FCM) push notifications alongside WorkManager background sync.

## 5. Production Security Checklist
- [ ] Claim the first-run Super Admin account immediately after first boot (or set `RMS_ADMIN_PASSCODE` in environment secrets).
- [ ] Enable 2FA (TOTP Authenticator) on all Super Admin and Reza HR Admin accounts.
- [ ] Set a strong `RMS_ENCRYPTION_KEY` before storing live payroll/bank details.
- [ ] Enable TLS/HTTPS only (Android `network_security_config.xml` already blocks cleartext HTTP on non-localhost hosts).
- [ ] Configure automated daily backups and set Usage & Budget Alert thresholds in **Super Admin → Usage & Alerts**.
