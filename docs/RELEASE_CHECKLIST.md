# MediaFlow Release Verification Checklist

This checklist must be executed and signed off prior to tagging any production release candidate.

---

## 📋 Pre-Release Quality Gates

### 1. Code Quality & Static Verification
- [ ] **Linter**: `npm run lint` completes with **0 errors and 0 warnings** across all source files.
- [ ] **Typecheck**: `tsc -b` passes without any implicit `any` or unresolved symbol errors.
- [ ] **Production Build**: `npm run build` succeeds, generating minimized bundle assets in `dist/`.
- [ ] **Dependency Audit**: `npm audit` reports zero critical or high vulnerabilities.

### 2. Automated Test Suite Verification
- [ ] **Unit & Integration Tests**: `npm test` passes 100% of tests (all 86 tests in 16 test files).
- [ ] **Benchmark Suite**: Run `npm test -- src/tests/integration/benchmarks.test.ts` and confirm SHA-256 integrity match across all strategies.
- [ ] **State Machine Invariants**: Verify all illegal job transitions (e.g. `completed` -> `downloading`) are blocked and throw `DownloadDomainError`.
- [ ] **Playlist Deduplication**: Verify that re-analyzing or re-adding an existing playlist never schedules duplicate job entries.

### 3. Security, Privacy & Compliance
- [ ] **Zero Credential Leaks**: Verify that bearer tokens, session cookies, and API keys are redacted in all logs and metadata.
- [ ] **Path Traversal Protection**: Ensure filenames strip relative traversal (`../`), null bytes (`\0`), and Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`).
- [ ] **URL Scheme Enforcement**: Ensure only `http:` and `https:` schemes are accepted; reject `file:`, `javascript:`, `data:`, `ftp:`.
- [ ] **Terms of Service Compliance**: Confirm the application strictly complies with platform terms and legal requirements. No DRM circumventing, cipher decryption, or unauthorized stream scraping.

### 4. Database Migrations & Persistence
- [ ] **Schema Versioning**: Verify all migrations up to current version (`002_performance_and_audit_fields`) execute cleanly on clean installs and existing databases.
- [ ] **Crash Recovery**: Verify that restarting with in-flight jobs recovers `.part` files if resumable or transitions non-resumable transfers to `failed` (`ERR_INTERRUPTED`).
- [ ] **Disk Space Pre-flight**: Ensure transfers abort with `ERR_INSUFFICIENT_DISK_SPACE` if target drive has less than required bytes + 50MB safety margin.

### 5. Media Processing & Tooling
- [ ] **FFmpeg Detection**: Check that `ffmpegService.detect()` correctly reports availability and version without crashing when FFmpeg is not installed.
- [ ] **Format Mismatch Safeguard**: Verify that video files are never silently renamed with audio extensions without FFmpeg transcoding.
- [ ] **Filename Templates**: Verify `{title}`, `{id}`, `{quality}`, `{ext}`, `{date}`, `{author}` variables interpolate accurately.

### 6. Desktop & Mobile Native Integration
- [ ] **Directory Picker**: Confirm directory selection works in Tauri native dialog, browser `showDirectoryPicker`, and fallback prompt.
- [ ] **System Notifications**: Test notification delivery on download completion and terminal failure.
- [ ] **Wake Lock**: Confirm `navigator.wakeLock` is acquired during active downloads and released when paused or completed.
- [ ] **Offline Handling**: Disconnect network and verify the UI displays the offline warning banner and pauses gracefully.
- [ ] **File Sharing**: Test native share sheet (`PlatformService.shareMedia`) for completed downloads.

---

## 🏷️ Release Tagging Procedure

1. Bump version in `package.json` and `src-tauri/tauri.conf.json`.
2. Update `CHANGELOG.md` with features, optimizations, and bug fixes.
3. Commit and push:
   ```bash
   git commit -am "chore(release): v1.0.0"
   git tag -a v1.0.0 -m "Release v1.0.0"
   git push origin main --tags
   ```
4. Verify GitHub Actions CI workflow triggers and all build matrix jobs complete successfully.
