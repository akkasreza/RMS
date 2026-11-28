# REZA MANAGEMENT SYSTEM (RMS) — Native Android Application

Genuine native Android client written in **Kotlin + Jetpack Compose + Material 3 + MVVM + Retrofit + Room + WorkManager**.

## Architecture
- Connects directly to the **Shared RMS REST API Backend** (`/api/*`) used by the Web Application.
- Uses unified authentication (`Authorization: Bearer <token>`), RBAC permission enforcement, and organizational hierarchy scoping.
- Offline-resilient local caching and pending attendance sync via **Room** and **WorkManager**.
- Supports **English, বাংলা, and اردو (RTL)** and Light/Dark Material 3 themes matching RMS Emerald (`#0F5132`), Navy (`#0F2942`), and Gold (`#B48A1E`).

## Opening & Building in Android Studio
1. Install **Android Studio Ladybug (2024.2+)** with **JDK 17** and **Android SDK Platform 35**.
2. Open this `/android` folder directly as an Android Studio project root.
3. Android Studio will automatically initialize Gradle `8.10.2` (or run `gradle wrapper --gradle-version 8.10.2` if building from CLI).
4. Configure the shared backend API URL in `gradle.properties` (`RMS_DEFAULT_API_BASE_URL`) or change it anytime from the Login screen → **Server URL**.
   - Local Android Emulator pointing to localhost port 3000: `http://10.0.2.2:3000/api/`
   - Production HTTPS deployment: `https://your-rms-domain.com/api/`
5. Build APK:
   - Debug APK: `./gradlew assembleDebug` → `app/build/outputs/apk/debug/app-debug.apk`
   - Release APK/AAB: `./gradlew assembleRelease` (after adding signing credentials in `keystore.properties`, never committed to Git).
