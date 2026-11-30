# Known Platform Limitations & Environment Testing Matrix

This document provides an explicit, transparent accounting of platform capabilities, operating system differences, and what can versus cannot be tested in the current development environment.

---

## 🖥️ 1. Tested & Verified in Available Environment

The current development environment is **Windows 64-bit** with **Node.js v20+** and **npm**. The following capabilities have been directly executed, validated, and tested:

| Component / Subsystem | Verification Method | Status |
| :--- | :--- | :--- |
| **Download Engine Streaming** | Local HTTP server integration test (16 test suites, 86 tests) | ✅ Fully Verified |
| **Segmented Ranged Downloads** | Multi-chunk byte range coordination & contiguous assembly | ✅ Fully Verified |
| **Bandwidth Limiter (Token Bucket)** | Rate cap test with measured speed & bounded memory | ✅ Fully Verified |
| **Crash Recovery & Reconciliation** | Simulated restart with partial `.part` verification | ✅ Fully Verified |
| **SQLite Migrations v1 & v2** | In-memory `node:sqlite` migration runner and queries | ✅ Fully Verified |
| **Security & Path Traversal** | Malicious paths, Windows reserved names, protocol injection | ✅ Fully Verified |
| **Sensitive Redaction Logger** | Authorization tokens, cookies, passwords scrubbed | ✅ Fully Verified |
| **Production Vite Web Bundle** | `npm run build` TypeScript compilation & Rollup minification | ✅ Fully Verified |
| **Code Linting** | `oxlint` static code analysis (0 errors, 0 warnings) | ✅ Fully Verified |

---

## 📱 2. Cross-Platform Architectural Differences & Constraints

### A. Windows Desktop
- **Filesystem**: Full read/write access to user directories. Filenames must avoid reserved names (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`) and trailing dots or spaces. MediaFlow's `sanitizeStrictFilename` automatically neutralizes these.
- **Background Execution**: Runs indefinitely in background when minimized to system tray via Tauri 2 desktop shell.
- **SQLite Engine**: Embedded `node:sqlite` in Node runtime; native bundled SQLite dynamic library in Tauri binary.

### B. macOS Desktop
- **Filesystem**: POSIX permissions; case-insensitive by default (APFS).
- **Security & Sandboxing**: Requires Apple Notarization (`xcrun notarytool`) and Hardened Runtime entitlements for network client connections (`com.apple.security.network.client`).
- **Background Execution**: Supported while process is active.

### C. Android Mobile
- **Filesystem (Scoped Storage)**: Android API 29+ enforces scoped storage. MediaFlow cannot write to arbitrary paths on the SD card. Files are saved in app-specific external storage or user-selected folders via the Storage Access Framework (SAF).
- **Background Execution**: Android suspends background processes during Doze mode unless a **Foreground Service** with a persistent notification icon is active (`android.permission.FOREGROUND_SERVICE_DATA_SYNC`).
- **Wake Lock**: `navigator.wakeLock` or Android `PARTIAL_WAKE_LOCK` is required to prevent CPU sleep during long transfers.

### D. iOS Mobile
- **Strict Sandbox**: iOS strictly confines apps to their own sandbox container (`<App_Home>/Documents`). Host filesystem browsing is impossible. Files must be exported using the iOS Share sheet (`UIActivityViewController`).
- **Background Download Limitations**:
  - WebKit and JavaScript threads are **frozen within 10 to 30 seconds** of backgrounding or screen locking.
  - JavaScript `fetch()` streaming cannot continue in the background.
  - Native background downloads on iOS require `NSURLSessionDownloadTask` with a background configuration.
  - MediaFlow uses foreground wake locks and pauses transfers gracefully when sent to background to prevent stream corruption.

---

## 🚫 3. Environment Testing Limitations (Untested Due to Missing Tooling)

The following items **could not be executed directly in the current Windows environment** due to missing hardware, platform SDKs, or credentials:

1. **Native iOS Binary Compilation & Simulator Execution**:
   - **Reason**: iOS builds strictly require **Apple macOS hardware** and **Apple Xcode 15+**. Cross-compiling iOS binaries from a Windows host is technically impossible.
   - **Status**: Code is architected behind portable TypeScript interfaces (`PlatformService`, `FileSystemService`), but native `.ipa` generation requires macOS CI runners.

2. **Native Android APK Build**:
   - **Reason**: Android Studio SDK and Android NDK are not pre-installed in the current environment terminal PATH.
   - **Status**: Code adheres to Android scoped storage and foreground service requirements; Android build instructions and Gradle configurations are documented in `docs/ANDROID_BUILD.md`.

3. **Production Authenticode & Apple Developer Code Signing**:
   - **Reason**: Requires hardware security keys (YubiKey/HSM) or private certificate credentials not stored in the repository.
   - **Status**: Development builds and unsigned bundles succeed; signing commands and procedures are documented in `docs/DESKTOP_BUILD.md`.

4. **Live External YouTube Video Scraping**:
   - **Reason**: Strict compliance with YouTube Terms of Service and legal standards. MediaFlow deliberately restricts unauthorized binary scraping and does not bypass DRM or cipher protections.
