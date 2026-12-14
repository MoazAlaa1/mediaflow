# Architecture

Two layers: a pure Dart core (`packages/mediaflow_core`) and a Flutter UI (`lib/`). The core has no Flutter dependency and is tested locally with `dart test`.

## Resume design
- Every task writes to `<final>.part` files (one per segment). The file length on disk is the source of truth for the resume offset.
- A `Range: bytes=0-0` probe learns the total size, range support and validators (ETag/Last-Modified). If they change, the stale parts are discarded.
- Downloads use ranged chunks (avoids YouTube throttling), with optional parallel segments per job.
- Errors are classified as: network (retry forever with capped backoff, status `waitingForNetwork`), expired link (403/410 -> re-resolve the URL and continue at the same offset), server (retry with backoff, counter resets after progress) and fatal.
- A stall watchdog aborts connections that receive no bytes for N seconds.
- Crash recovery: tasks that were `downloading` at startup are re-queued and resume from their parts.
- Task state is persisted in an atomic JSON store (no native SQLite dependency).

## Queue
`QueueManager` owns all tasks. It enforces the max concurrent downloads, schedules playlist items fairly, auto-retries, applies the filename template and collision policy, waits while offline (`online` flag), and exposes `changes`, a stream of the task list. Desktop HD downloads add a `processing` step that merges video and audio with ffmpeg.

## State layer
Riverpod providers in `lib/state/providers.dart` expose the core to the UI: `appPathsProvider`, `settingsProvider` (persisted `AppSettings`), `queueManagerProvider`, `youtubeResolverProvider`, `httpSourceProvider`, `ffmpegProvider`/`ffmpegPathProvider`/`canMergeProvider`, and derived task lists `tasksProvider`, `activeTasksProvider` and `completedTasksProvider`. Pages only watch providers and call `QueueManager` methods. The analyze flow on the Home page has its own controller in `lib/state/analyze_controller.dart`.

## Platform services (`lib/platform/`)
- `ConnectivityWatcher` sets `queue.online` from `connectivity_plus`, so downloads pause while offline and resume when the network returns.
- `DownloadNotifier` shows completion/failure notifications (`flutter_local_notifications`) according to settings.
- `BackgroundService` runs an Android foreground service (`flutter_foreground_task`) while downloads are active.
- `file_actions.dart` provides folder picking, opening a file and revealing it in the file manager.
- `tool/patch_platforms.dart` applies the permissions and manifest/plist changes to the generated platform folders.
