# MediaFlow

MediaFlow is a cross-platform download manager written in Flutter for Windows, macOS, Linux, Android and iOS. It downloads YouTube videos, Shorts and playlists, plus direct file links, and is built so that a download is never lost: it survives network drops, app crashes, restarts and expired links, and continues from the bytes already on disk.

## Features

- Resumable downloads that survive connection drops, crashes, restarts and expired stream links (the link is re-resolved and the download continues at the same offset).
- YouTube video, Shorts and playlist support through `youtube_explode_dart` (pure Dart, no external tools needed on mobile).
- HD video on desktop: separate video and audio streams are merged with ffmpeg.
- Mobile: 360p muxed video, or audio-only (m4a/webm).
- Parallel segments per download, configurable concurrency and speed limit.
- Automatic retry, stall watchdog, and waiting for the network to return.
- Notifications on completion and failure; Android foreground service keeps downloads alive in the background.
- Light/dark Material 3 UI, sidebar on desktop and bottom navigation on mobile.

## Architecture

- `packages/mediaflow_core/` - pure Dart: resumable engine, queue manager, settings, JSON task store, YouTube resolver, HTTP adapter, ffmpeg merge. Tested with the plain Dart SDK.
- `lib/` - Flutter UI and platform glue:
  - `state/` - Riverpod providers and controllers
  - `pages/` - Home, Downloads, Completed, Settings, About
  - `widgets/` - shared widgets (e.g. task tile)
  - `platform/` - connectivity, notifications, Android foreground service, file actions
  - `ui/` - theme, shell/navigation, formatting helpers

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for details.

## Development

Core tests (no Flutter needed):

```sh
cd packages/mediaflow_core
dart test
```

App (requires the Flutter SDK). Platform folders are not committed; generate them and patch the configuration:

```sh
flutter create --org com.mediaflow --project-name mediaflow --platforms=windows,linux,macos,android,ios .
dart tool/patch_platforms.dart
flutter pub get
flutter run
```

## Builds

GitHub Actions (`.github/workflows/ci.yml`) analyzes and tests the core and the app, then builds Windows, Linux, macOS, Android (APK) and iOS (unsigned IPA). Download the results from the workflow run's artifacts.

## ffmpeg

HD merging on desktop needs ffmpeg. MediaFlow looks for it on `PATH`, or you can set the path in Settings. Without ffmpeg, only muxed formats and audio-only downloads are offered. Mobile builds do not use ffmpeg.

## Legal

Use MediaFlow only for content you own or are permitted to download. Respect copyright law and the terms of service of the sites you download from. The authors are not responsible for misuse.
