# Desktop Release Build Guide

MediaFlow packages as a lightweight, secure native desktop application across **Windows**, **macOS**, and **Linux** using **Tauri 2**.

---

## 💻 1. Windows Release Build

### Requirements
- Windows 10/11 64-bit
- Visual Studio 2022 Build Tools (with C++ development workload)
- Rust stable (`rustup default stable-x86_64-pc-windows-msvc`)
- WebView2 Runtime (pre-installed on Windows 10/11)

### Build Commands
```bash
# Build production bundle and Windows installers (.msi and .exe / NSIS)
npm run build
npm run tauri build
```
Output artifacts will be generated in:
`src-tauri/target/release/bundle/nsis/` (Setup `.exe`)
`src-tauri/target/release/bundle/msi/` (Windows Installer `.msi`)

### Code Signing (Production Release)
To avoid Windows SmartScreen warnings:
1. Obtain an EV or Standard Code Signing Certificate from a trusted Certificate Authority (e.g. DigiCert, Sectigo).
2. Set environment variables:
   - `TAURI_SIGNING_PRIVATE_KEY`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
3. Or sign the resulting binary via `signtool.exe`:
   ```powershell
   signtool sign /tr http://timestamp.digicert.com /td sha256 /fd sha256 /a "src-tauri/target/release/bundle/nsis/MediaFlow-setup.exe"
   ```

---

## 🍏 2. macOS Release Build

### Requirements
- macOS 12 (Monterey) or higher
- Apple Silicon (M1/M2/M3) or Intel Mac
- Xcode 15+ and Command Line Tools (`xcode-select --install`)
- Active Apple Developer Program membership (for Notarization)

### Build Commands
```bash
# Universal binary (Apple Silicon + Intel)
npm run tauri build -- --target universal-apple-darwin
```
Output artifacts:
`src-tauri/target/universal-apple-darwin/release/bundle/dmg/MediaFlow.dmg`
`src-tauri/target/universal-apple-darwin/release/bundle/macos/MediaFlow.app`

### Code Signing & Apple Notarization
1. Configure entitlements in `src-tauri/Entitlements.plist` enabling Hardened Runtime and Network client access.
2. Export signing credentials:
   ```bash
   export APPLE_CERTIFICATE="..."
   export APPLE_CERTIFICATE_PASSWORD="..."
   export APPLE_SIGNING_IDENTITY="Developer ID Application: Your Org (TEAM_ID)"
   export APPLE_ID="developer@org.com"
   export APPLE_PASSWORD="app-specific-password"
   export APPLE_TEAM_ID="TEAM_ID"
   ```
3. Tauri 2 automatically submits the DMG to Apple Notary Service during `tauri build`.

---

## 🐧 3. Linux Release Build

### Requirements
- Ubuntu 22.04 LTS / Debian 12 / Fedora 38+
- Required development packages:
  ```bash
  sudo apt update && sudo apt install -y \
    libwebkit2gtk-4.1-dev \
    build-essential \
    curl \
    wget \
    file \
    libssl-dev \
    libgtk-3-dev \
    libayatana-appindicator3-dev \
    librsvg2-dev
  ```

### Build Commands
```bash
npm run tauri build
```
Output artifacts:
`src-tauri/target/release/bundle/appimage/MediaFlow.AppImage`
`src-tauri/target/release/bundle/deb/MediaFlow.deb`
