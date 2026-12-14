# Flutter migration plan

Goal: replace the React/Tauri app with one Flutter codebase for Windows, macOS, Linux, Android and iOS.
Every download must survive network drops, app crashes, expired stream links and restarts, and resume from the bytes already on disk.

## Decisions
- **Layout**: `packages/mediaflow_core/` is pure Dart (engine, queue, YouTube resolver, ffmpeg). It is tested locally with the Dart SDK only. The Flutter UI lives at the repo root.
- **Toolchain**: no local Flutter install. Local: Dart SDK (`D:\DevData\dart-sdk`). Flutter analyze/test/builds run in GitHub Actions.
- **YouTube**: `youtube_explode_dart` (pure Dart, works on mobile). The previous app only downloaded through a yt-dlp dev-server plugin, which did not exist in release builds.
- **HD video**: desktop merges video+audio with ffmpeg (auto-detected or a configured path). Mobile offers 360p muxed, audio-only (m4a/webm), or video-only.
- **Persistence**: atomic JSON task store (no native SQLite dependency).

## Resume design (core)
- Every task writes to `<final>.part` files (one per segment). The file length on disk is the source of truth for the resume offset.
- A `Range: bytes=0-0` probe learns the total size, range support and validators (ETag/Last-Modified). If they change, the stale parts are discarded.
- Downloads use ranged chunks (avoids YouTube throttling), with optional parallel segments per job.
- Errors are classified as: network (retry forever with capped backoff, status `waitingForNetwork`), expired link (403/410 → re-resolve the URL and continue at the same offset), server (retry with backoff, counter resets after progress) and fatal.
- A stall watchdog aborts connections that receive no bytes for N seconds.
- Crash recovery: tasks that were `downloading` at startup are re-queued and resume from their parts.

## Steps (one or two per session, each ends in a commit)
1. [x] Snapshot React work, write this plan, install Dart SDK.
2. [x] Core: task model, resumable segmented engine, JSON task store, tests (local HTTP server with drops, 200-fallback, expiry refresh, validator change).
3. [x] Core: queue manager (concurrency, fair playlist scheduling, auto-retry, crash recovery, network wait), settings, filename template/sanitizer, URL classifier; tests.
4. [x] Core: YouTube resolver (video/shorts/playlist, formats, URL refresh), generic HTTP adapter, ffmpeg merge service; tests.
5. [x] Flutter app: Riverpod state, Material 3 theme (light/dark), responsive shell (sidebar desktop / bottom nav mobile), pages: Home/Analyze, Downloads, Completed, Settings, About.
6. [x] Platform: connectivity-triggered resume, notifications, Android foreground service, folder picker, open file/folder; GitHub Actions builds (Windows, Android, Linux, macOS, iOS unsigned).
7. [x] Remove React/Tauri/Vite, rewrite README and docs.

## Status
Steps 5–7 were written without a local Flutter SDK; the first `flutter analyze`/build happens in GitHub Actions. Expect a round of compile fixes after the first CI run.
