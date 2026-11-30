# MediaFlow — Professional Cross-Platform Media Download Manager

**MediaFlow** is a modern, high-performance desktop and mobile media download workstation built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **Zustand**, **Zod**, and **Tauri 2**.

---

## 🚀 Phase 3: Performance, Recovery, Native Integration & Release Engineering

Phase 3 enhances MediaFlow with high-throughput parallel ranged downloads, token-bucket bandwidth limiting, a fair scheduler preventing playlist starvation, automatic crash recovery with filesystem reconciliation, pre-flight disk space assertion, sensitive credential redaction, native desktop/mobile platform integrations, and a repeatable benchmark suite.

---

## ⚡ Performance & Bandwidth Optimization

1. **Parallel Segmented Downloads (`RangedDownloadCoordinator`)**:
   - Detects remote `Accept-Ranges: bytes` capability and non-adaptive media suitability (> 256 KB).
   - Distributes transfers across 2–4 parallel non-overlapping byte ranges (`Range: bytes=start-end`).
   - Validates server status (`206 Partial Content`) and `Content-Range` byte alignment.
   - Contiguously merges segments into the final binary with zero corruption and atomic rename.
   - Automatically degrades and falls back smoothly to single-stream download if range requests fail.

2. **Configurable Bandwidth Throttling (`BandwidthLimiter`)**:
   - Token-bucket rate-limiter supporting configurable caps (`bandwidthCapKbps`).
   - Provides smooth backpressure flow control without CPU-burning busy loops.
   - Strictly bounds memory growth below 5 MB during high-speed transfers.

3. **Fair Queue Scheduler (`QueueScheduler`)**:
   - Enforces global maximum active jobs (`maxSimultaneousJobs`, default 3).
   - Enforces per-provider concurrency limits (e.g. YouTube: 2, Direct HTTP: 4).
   - Fair interleaved round-robin scheduling across playlists and standalone jobs so large playlists never starve independent downloads.

4. **Adaptive Retry Backoff with Jitter (`waitRetryDelay`)**:
   - Exponential backoff with randomized jitter preventing thundering-herd server crashes.
   - Enforces a terminal retry limit (3 attempts), transitioning to terminal `failed` (`ERR_MAX_RETRIES_EXCEEDED`).

---

## 🛡️ Reliability, Recovery & Security

1. **Storage Reconciliation on Startup (`reconcileQueueWithStorage`)**:
   - On application startup or crash recovery, reconciles database records with actual `.part` and target files on disk.
   - Validates completed files: flags missing target files if moved or deleted.
   - Restores interrupted resumable jobs: measures exact `.part` file size, sets status to `paused`, and clears volatile speed/ETA metrics.
   - Corrupted non-resumable files are deleted and transitioned to clean retryable `failed` states.

2. **Orphaned Temporary File Cleanup (`cleanupOrphanedTempFiles`)**:
   - Scans storage for leftover `.part` files not referenced by any active or paused jobs, safely reclaiming disk space.

3. **Pre-flight Storage Space Assertion (`assertSufficientDiskSpace`)**:
   - Checks host drive storage before starting a transfer.
   - Fails immediately with `ERR_INSUFFICIENT_DISK_SPACE` if available space is less than `requiredBytes + 50MB` safety cushion.

4. **Sensitive Credential Redaction (`RedactingLogger`)**:
   - Regex-based and deep object redaction of `Bearer` tokens, `Cookie:`, `Authorization:`, passwords, and API keys.
   - Guarantees credentials are never stored in diagnostic logs, ordinary job metadata, or telemetry.

5. **Path Traversal & Malicious Filename Prevention**:
   - Neutralizes relative traversal sequences (`../`, `..\`), null bytes (`\0`), and Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`).

---

## 📊 Measured Benchmark Results

All benchmark metrics represent **actually measured results** collected during automated test execution on the current environment against a local controlled HTTP server with an 8.0 MB test payload:

| Strategy | Payload Size | Time (ms) | Throughput (MB/s) | Memory Delta (MB) | SHA-256 Integrity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Baseline Single-Stream Transfer** | 8.0 MB | 793.1 ms | 10.1 MB/s | 0 MB | ✅ 100% Match |
| **Optimized Parallel Ranged (4 Segments)** | 8.0 MB | 260.4 ms | 30.7 MB/s | 1.4 MB | ✅ 100% Match |
| **Bandwidth Capped (16384 kbps / ~2 MB/s)** | 2.0 MB | 4964.2 ms | 0.4 MB/s | 0.8 MB | ✅ 100% Match |
| **Interrupted Transfer Recovery (50% Resumed)** | 8.0 MB | 178.4 ms | 22.4 MB/s | 0.5 MB | ✅ 100% Match |

> [!TIP]
> Parallel segmented downloading achieved a **3.0x throughput speedup** over single-stream transfers while maintaining 100% SHA-256 byte-for-byte fidelity and bounded heap consumption.

Detailed benchmark methodology and report: [BENCHMARK_REPORT.md](file:///d:/Projects/Antigravity/Youtube-Downloader-App/docs/BENCHMARK_REPORT.md).

---

## 📱 Native Desktop & Mobile Integration

MediaFlow abstracts platform-specific capabilities behind strict TypeScript interfaces (`PlatformService`, `FileSystemService`, `FFmpegService`):

- **Directory Picker**: Native Tauri dialog on desktop, browser `showDirectoryPicker` on modern browsers, and clean prompt fallback.
- **System Notifications**: Native OS notifications for completed and failed downloads.
- **Screen Wake Lock**: Prevents OS suspension and CPU sleep during active media transfers.
- **Network Interruption Handling**: Detects offline/online transitions; renders an accessible sticky status banner and auto-resumes transfers on reconnect.
- **Native File Sharing**: Integrates with system share sheets (`UIActivityViewController` on iOS, Android Share, Web Share API) to open or export finished media.
- **FFmpeg Integration**: Probes `ffmpeg` / `ffprobe` availability and version; enforces that video containers are never silently renamed without proper transcoding.

### Detailed Build & Platform Guides
- 📖 [Development Setup Guide](file:///d:/Projects/Antigravity/Youtube-Downloader-App/docs/DEVELOPMENT.md)
- 💻 [Desktop Release Build Guide (Windows, macOS, Linux)](file:///d:/Projects/Antigravity/Youtube-Downloader-App/docs/DESKTOP_BUILD.md)
- 📱 [Android Build Guide & Scoped Storage](file:///d:/Projects/Antigravity/Youtube-Downloader-App/docs/ANDROID_BUILD.md)
- 🍏 [iOS Build Guide & Platform Constraints](file:///d:/Projects/Antigravity/Youtube-Downloader-App/docs/IOS_BUILD.md)
- 📋 [Pre-Release Verification Checklist](file:///d:/Projects/Antigravity/Youtube-Downloader-App/docs/RELEASE_CHECKLIST.md)
- ⚠️ [Known Platform Limitations & Testing Matrix](file:///d:/Projects/Antigravity/Youtube-Downloader-App/docs/PLATFORM_LIMITATIONS.md)

---

## 🧪 Automated Testing & Verification

MediaFlow maintains an automated test suite of **86 tests across 16 test suites**:

```bash
# Run Vitest test suite
npm test

# Run code linter
npm run lint

# Run type check and production bundle build
npm run build
```

### Test Suites Overview
1. `benchmarks.test.ts`: Automated performance benchmarks (baseline vs parallel vs throttled vs resumed).
2. `security-and-recovery.test.ts`: Path traversal, Windows reserved names, URL protocols, credential redaction, disk space, and crash reconciliation.
3. `http-download-engine.test.ts`: Real chunked HTTP streaming, Range pause & resume, timeout handling, atomic finalization.
4. `queue-concurrency.test.ts`: Concurrency pool limit enforcement.
5. `playlist-processing.test.ts`: Manifest track ordering, deduplication, item-level retry, dual-metric progress.
6. `sqlite-repository.test.ts`: Versioned migrations, job persistence, restart recovery.
7. `source-adapters.test.ts`: YouTube oEmbed parsing, platform restriction enforcement.
8. `state-machine.test.ts`: State machine validation, retry eligibility.
9. `collision-resolver.test.ts`: Rename suffixing, overwrite, and skip policies.
10. `event-bridge.test.ts`: Monotonic sequence generation, ring-buffer diagnostic logging.
11. `url-validator.test.ts`: URL classification, normalizer, sanitization.
12. `job-card.test.tsx`, `download-store.test.ts`, `settings-store.test.ts`, `formatters.test.ts`, `progress-calculator.test.ts`.
