# MediaFlow — Professional Cross-Platform Media Download Manager (Phase 1)

**MediaFlow** is a modern, high-performance desktop and mobile media download workstation built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **Zustand**, **Zod**, and **Tauri 2**.

Phase 1 focuses on the solid production foundation, type-safe domain models, pluggable adapter architecture, rich state machine, and complete responsive UI.

---

## 🚀 Key Features in Phase 1

### 1. Unified Dashboard
- **URL Input & Direct Paste**: Supports single video and playlist links, with automatic clipboard read support.
- **Smart URL Classification**: Real-time detection of YouTube videos, shortened links (`youtu.be`), YouTube Shorts, and playlists (`list=...` query parameters).
- **Format & Quality Configuration Dialog**: Choose between full video (MP4, MKV, WebM) or audio-only demux (MP3, M4A, FLAC, Opus) with resolution presets (4K/2160p, 1080p, 720p, 480p, 320 kbps) and estimated file sizes.
- **Destination Folder Selection**: Folder picker with native Tauri bridge support and browser fallback.
- **Activity & Storage Cards**: Live counts for active, queued, and completed jobs, plus disk space utilization metrics.
- **Quick Sample Testing**: One-click demo chips to test single video or playlist workflows without external scraping.

### 2. Download Queue & Concurrency Management
- **Reusable Job Cards**: Complete with thumbnail previews, duration overlays, format badges, animated progress bars, downloaded/total byte counts, current transfer speeds, and real-time ETAs.
- **Full State Machine**: States include `queued`, `analyzing`, `downloading`, `paused`, `completed`, `failed`, and `canceled`.
- **Concurrency Pool**: Automatically starts queued jobs as download slots become available based on performance settings (default: 3 concurrent jobs).
- **Interactive Controls**: Pause, resume, cancel, retry on failure, remove from list, and open destination folder.
- **Playlist Hierarchies**: Playlist-level progress summary that mathematically distinguishes count-based progress (items completed vs total) from average item percentage and weighted byte percentage. Includes expandable individual item breakdowns.

### 3. Filter, Search & Bulk Actions
- **Status Filter Chips**: All, Downloading, Queued, Paused, Completed, Failed.
- **Media Type Filter**: All, Video, Audio.
- **Sorting Options**: Sort by date, progress, file size, or title (with ascending/descending toggle).
- **Bulk Queue Controls**: Pause All, Resume All, Cancel All, and Clear Finished.

### 4. Settings Center
- **General**: Theme mode (Dark, Light, System), language placeholder, startup behavior options (launch at boot, start minimized).
- **Downloads**: Default output folder, customizable filename templates (`{title} [{id}] [{quality}].{ext}`), collision policies (`rename`, `overwrite`, `skip`), auto-start toggle.
- **Media**: Default container format, default stream quality preset, audio-only preference, subtitle injection options (`none`, `embed`, `srt`).
- **Performance**: Maximum simultaneous downloads (1–10), parallel connection limits per job (1–16), bandwidth capping.
- **Network**: HTTP timeout configuration, retry counts (0–10), retry backoff algorithm (`exponential`, `linear`, `none`).
- **Notifications**: Job completion and failure notifications, completion chime audio toggle.
- **Storage**: Automatic queue cleanup on exit, history retention periods, and storage statistics.
- **Advanced & Diagnostics**: Built-in event stream log viewer modal, user agent customization, mock adapter toggle, and one-click reset to defaults.

---

## 🛠️ Architecture & Clean Code Structure

The codebase follows a decoupled, interface-driven architecture:

```
src/
├── domain/                  # Pure TypeScript domain models & validation schemas
│   ├── models/
│   │   ├── download-job.ts    # DownloadJob, DownloadProgress, MediaFormat, QualityPreset
│   │   ├── playlist-job.ts    # PlaylistJob, PlaylistItem, PlaylistProgress
│   │   ├── download-options.ts# DownloadOptions, CollisionPolicy
│   │   ├── settings.ts        # AppSettings, Zod schemas, defaults
│   │   └── errors.ts          # StructuredError, DownloadDomainError
│   └── index.ts
├── services/                # Decoupled contracts, engine, and adapters
│   ├── contracts/
│   │   ├── source-adapter.ts      # SourceAdapter interface
│   │   ├── download-engine.ts     # DownloadEngine interface
│   │   ├── queue-repository.ts    # DownloadQueueRepository interface
│   │   ├── settings-repository.ts # SettingsRepository interface
│   │   └── filesystem-service.ts  # FileSystemService interface
│   ├── adapters/
│   │   ├── mock-source-adapter.ts # Clearly marked [DEMO MOCK] adapter for preview
│   │   └── provider-registry.ts   # Multi-provider registry
│   ├── engine/
│   │   └── simulated-download-engine.ts # Faithful state transition & chunk engine
│   ├── repositories/
│   │   ├── local-settings-repository.ts # LocalStorage with Zod schema validation
│   │   └── local-queue-repository.ts    # LocalStorage queue persistence
│   ├── filesystem/
│   │   └── web-filesystem-service.ts    # Tauri 2 native bridge + browser fallback
│   └── service-container.ts             # Service locator / dependency injection
├── state/                   # Zustand global state stores
│   ├── download-store.ts    # Queue state, concurrency scheduler, job actions
│   ├── settings-store.ts    # Persistent settings, theme switching
│   └── ui-store.ts          # Navigation, modals, notifications, search query
├── utils/                   # Pure utility functions
│   ├── url-validator.ts     # URL parser, classifier, filename sanitization
│   ├── progress-calculator.ts # Playlist aggregate metrics & weighted byte logic
│   ├── formatters.ts        # Bytes, durations, transfer speeds, ETAs, dates
│   └── cn.ts                # Tailwind classnames merger
├── components/
│   ├── common/              # Reusable design system primitives
│   │   ├── Button.tsx, Input.tsx, Badge.tsx, ProgressBar.tsx, Modal.tsx,
│   │   ├── EmptyState.tsx, ToastContainer.tsx, ErrorBoundary.tsx
│   └── layout/              # Responsive app shell
│       ├── AppLayout.tsx, Sidebar.tsx, TopToolbar.tsx, Header.tsx, MobileNav.tsx
├── features/
│   ├── downloads/           # Feature UI: AnalyzeForm, MediaConfigDialog, JobCard, etc.
│   └── settings/            # Feature UI: SettingsView (all 8 sections)
├── pages/                   # Application views
│   ├── DashboardPage.tsx, DownloadsPage.tsx, QueuePage.tsx,
│   ├── CompletedPage.tsx, SettingsPage.tsx, AboutPage.tsx
└── tests/                   # Vitest unit and integration tests
```

---

## ⌨️ Global Keyboard Shortcuts

| Shortcut | Description |
| :--- | :--- |
| `Ctrl + K` / `Cmd + K` | Focus global search bar |
| `Ctrl + P` / `Cmd + P` | Pause all active downloads |
| `Ctrl + V` / `Cmd + V` | Quick paste URL into analyzer |
| `?` | Open keyboard shortcuts reference dialog |
| `Esc` | Dismiss active modals or clear popups |

---

## 🧪 Testing & Quality Assurance

The project includes unit and integration tests covering:
- **URL Validation & Normalization**: Standard URLs, shortened URLs, Shorts, Playlists, and filename traversal sanitization.
- **Progress Calculations**: Count-based completion percentage vs weighted byte percentage vs average item percentage.
- **Formatting Utilities**: Bytes, duration (`MM:SS` & `HH:MM:SS`), speed (`MB/s`), and ETA.
- **Settings Store**: Persistence, Zod schema validation, theme toggling, and reset to defaults.
- **Download Store**: Queue lifecycle, concurrency limit enforcement, state transitions, bulk actions, and playlist item generation.
- **JobCard Rendering**: Badge rendering, progress updates, and action triggers.

Run tests:
```bash
npm test
```

Type check and production build:
```bash
npm run build
```

Linting:
```bash
npm run lint
```

---

## 🖥️ Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

3. Open `http://localhost:5173/` in your browser.

---

## 📱 Tauri 2 Desktop & Mobile Readiness

The project is structured for compilation with **Tauri 2**:
- `src-tauri/Cargo.toml`: Configured with `tauri 2.0`, `tauri-plugin-dialog`, and `tauri-plugin-shell`.
- `src-tauri/tauri.conf.json`: Configured with window geometry, secure CSP, and asset distribution paths.
- `web-filesystem-service.ts`: Dynamically detects Tauri's native runtime environment.

To run inside Tauri (requires Rust installed):
```bash
npm run tauri dev
```

---

## 🔒 Security & Compliance

- **No Shell Execution**: The application never constructs or executes shell commands from user-supplied URLs or filenames.
- **Strict Filename Sanitization**: User-derived filenames are stripped of path traversal characters (`..`, `/`, `\`) and shell metacharacters (`;`, `&`, `|`, `` ` ``, `$`).
- **No Scraping or DRM Bypass**: Phase 1 provides sample demo data in development mode. No unauthorized content retrieval or authentication circumvention is implemented.

---

## 🗺️ Phase 2 Roadmap

- **yt-dlp Engine Integration**: Native Rust extraction backend invoking `yt-dlp` through Tauri commands.
- **Live Stream Splitting**: Segment-based streaming using `ffmpeg` for container remuxing.
- **SQLite Queue Persistence**: Transition from LocalStorage to embedded SQLite for large queues (10,000+ items).
- **System Tray & Native Push Notifications**: Native OS notification hooks on Windows, macOS, Linux, Android, and iOS.
