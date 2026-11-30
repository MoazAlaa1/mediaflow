# Android Release Build Guide

MediaFlow supports building native Android packages using **Tauri 2 Mobile** and the **Android NDK**.

---

## 📱 1. Android Prerequisites & SDK Environment

- **Java Development Kit (JDK)**: OpenJDK 17 or 21 (`JAVA_HOME` configured).
- **Android Studio**: Android Studio Jellyfish (2023.3.1) or higher.
- **Android SDK Components**:
  - Android SDK Platform `API 34` (Android 14)
  - Android SDK Build-Tools `34.0.0`
  - Android NDK (`r26b` or higher)
  - Android SDK Command-line Tools
  - CMake `3.22.1+`
- **Rust Android Targets**:
  ```bash
  rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
  ```
- **Environment Variables**:
  ```bash
  export ANDROID_HOME="$HOME/Android/Sdk"
  export NDK_HOME="$ANDROID_HOME/ndk/<ndk-version>"
  ```

---

## ⚙️ 2. Tauri Android Project Initialization

Initialize the native Android Gradle wrapper:
```bash
npx tauri android init
```
This generates the native Android project in `src-tauri/gen/android`.

---

## 🔒 3. Android Permissions & Filesystem Constraints

### Android Permissions (`AndroidManifest.xml`)
MediaFlow requests the least-privilege set of permissions:
```xml
<!-- Network access for streaming media -->
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

<!-- Foreground service for persistent media downloading when app is backgrounded -->
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />

<!-- Notifications on Android 13+ (API 33+) -->
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

<!-- Wake lock to prevent CPU sleep during active downloads -->
<uses-permission android:name="android.permission.WAKE_LOCK" />
```

### Android Filesystem Scoped Storage Limitations
- **Scoped Storage (API 29+)**: Android enforces strict scoped storage. MediaFlow cannot perform arbitrary unrestricted writes to `/sdcard/` or other app private directories.
- **Permitted Storage**:
  1. **App-Specific External Directory**: `context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)` (no special storage permissions needed).
  2. **Public Downloads via Storage Access Framework (SAF)**: Using Android `ACTION_CREATE_DOCUMENT` or `ACTION_OPEN_DOCUMENT_TREE` directory picker.
- **Background Execution**: On Android, background transfers require a **Foreground Service** displaying a persistent notification. Android's aggressive battery optimizations (`Doze mode`) will kill background tasks unless a foreground service or Android `DownloadManager` is used.

---

## 📦 4. Release Build Commands

### Generating a Release Keystore
```bash
keytool -genkey -v -keystore release-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias mediaflow-alias
```

### Configure Gradle Signing (`src-tauri/gen/android/app/build.gradle.kts`)
Pass keystore credentials via environment variables:
```bash
export KEYSTORE_FILE="/path/to/release-key.jks"
export KEYSTORE_PASSWORD="password"
export KEY_ALIAS="mediaflow-alias"
export KEY_PASSWORD="password"
```

### Build Android App Bundle (AAB for Google Play) and APK
```bash
# Build universal APK for local testing
npx tauri android build --apk

# Build production Android App Bundle (AAB) for Google Play Store
npx tauri android build --aab
```

Output artifacts:
`src-tauri/gen/android/app/build/outputs/apk/release/app-release-unsigned.apk`
`src-tauri/gen/android/app/build/outputs/bundle/release/app-release.aab`
