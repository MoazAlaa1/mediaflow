# iOS Release Build Guide & Technical Constraints

MediaFlow supports packaging as an iOS native application using **Tauri 2 Mobile**, **Xcode**, and **CocoaPods**.

---

## 🍎 1. Mandatory macOS Tooling & Prerequisites

Building for iOS **strictly requires an Apple macOS computer**. iOS binaries cannot be cross-compiled from Windows or Linux.

### Hardware & Software Requirements
- **Hardware**: Mac computer (Apple Silicon M1/M2/M3 or Intel).
- **macOS Version**: macOS Sonoma (14.0) or higher.
- **Xcode**: Xcode 15.3+ installed from the Mac App Store.
- **Xcode Command Line Tools**: `xcode-select --install`.
- **CocoaPods**: `sudo gem install cocoapods`.
- **Apple Developer Account**: Required for code signing, provisioning profiles, and App Store / TestFlight distribution.
- **Rust iOS Toolchain**:
  ```bash
  rustup target add aarch64-apple-ios x86_64-apple-ios aarch64-apple-ios-sim
  ```

---

## ⚠️ 2. Verified iOS Platform Constraints & Limitations

MediaFlow explicitly documents the following verified platform differences and limitations on iOS:

### 1. No Arbitrary Background Execution
- **OS Enforced Freezing**: iOS aggressively suspends background application execution. When a user switches apps or locks the screen, the WebKit rendering thread and JavaScript engine are frozen within approximately 10 to 30 seconds.
- **Requirement for Background Downloads**: To download large media files while an iOS app is backgrounded or locked, the transfer cannot use JavaScript `fetch()` streaming. Instead, it requires native `NSURLSessionDownloadTask` with a background configuration (`URLSessionConfiguration.background(withIdentifier:)`).
- **MediaFlow Strategy**: MediaFlow uses the screen Wake Lock API (`navigator.wakeLock`) while downloads are active in the foreground, and detects background transitions to pause transfers gracefully rather than leaving streams in corrupted states.

### 2. Strict Sandbox Filesystem Access
- iOS enforces absolute app sandboxing. The app **has zero access** to the host filesystem, `/sdcard`, or other application containers.
- Permitted local directories are strictly:
  - `<Application_Home>/Documents/` (Persistent, backed up to iCloud)
  - `<Application_Home>/Library/Caches/` (Temporary, non-backed up)
- MediaFlow provides a native Share sheet (`UIActivityViewController` via `PlatformService.shareMedia()`) allowing users to export finished media directly to the Photos library, Files app, or third-party apps (e.g. VLC).

---

## 🛠️ 3. Initialization & Build Commands

### Step 1: Initialize Tauri iOS Project
```bash
npx tauri ios init
```
This generates the native Xcode workspace in `src-tauri/gen/apple/MediaFlow.xcodeproj`.

### Step 2: Configure Code Signing in Xcode
1. Open the project in Xcode:
   ```bash
   open src-tauri/gen/apple/MediaFlow.xcodeproj
   ```
2. Navigate to **Signing & Capabilities**:
   - Select your registered **Development Team**.
   - Set a unique **Bundle Identifier** (e.g. `com.yourorg.mediaflow`).
   - Enable **Automatically manage signing**.

### Step 3: Run on Simulator or Physical iOS Device
```bash
# Run on connected iOS device
npx tauri ios dev --device

# Run on iOS Simulator
npx tauri ios dev --target aarch64-apple-ios-sim
```

### Step 4: Release Archive & App Store Distribution
```bash
npx tauri ios build --export-method app-store
```
The resulting `.ipa` archive will be generated in `src-tauri/gen/apple/build/` ready for upload to **App Store Connect** and **TestFlight** via `xcrun altool` or Xcode Organizer.
