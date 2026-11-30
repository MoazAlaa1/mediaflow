# Reproducible Development Setup Guide

MediaFlow is built with modern, reproducible web and native desktop technologies: **React 19**, **TypeScript 5.x**, **Tailwind CSS v4**, **Vite 8**, **Zustand**, and **Tauri 2**.

---

## 🛠️ Prerequisites

- **Node.js**: `v20.0.0` or higher (Node 20+ includes native `node:sqlite` used by our persistent storage and integration test suite).
- **Package Manager**: `npm` v10+ (or `pnpm` / `bun`).
- **Rust Toolchain** (Only required for building native desktop/mobile binaries with Tauri 2):
  - Rust `1.77+` (`rustup update stable`)
  - Platform C++ build tools:
    - **Windows**: Visual Studio 2022 C++ Build Tools with English language pack.
    - **macOS**: Xcode Command Line Tools (`xcode-select --install`).
    - **Linux**: `libwebkit2gtk-4.1-dev`, `build-essential`, `curl`, `wget`, `file`, `libssl-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`.

---

## 📥 Setup Instructions

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/your-org/youtube-downloader-app.git
cd youtube-downloader-app
npm install
```

### 2. Run Local Development Server
```bash
npm run dev
```
Open `http://localhost:5173` in your browser. The app runs with full UI capabilities and mock or direct HTTP streaming adapters.

### 3. Run Quality Assurance Commands
```bash
# Run all 86 unit, integration, and security tests
npm test

# Run code linter
npm run lint

# Run TypeScript typecheck and production bundle build
npm run build
```

---

## 📂 Project Structure

```
├── docs/                      # Technical specifications, build guides & benchmarks
├── src/
│   ├── benchmarks/            # Repeatable benchmark suite with local HTTP server
│   ├── components/            # Shared UI design system (buttons, modals, badges)
│   ├── domain/                # Core domain models (jobs, playlists, settings, errors)
│   ├── features/              # Feature slices (downloads, queue, settings)
│   ├── pages/                 # Route views (Dashboard, Queue, Completed, Settings)
│   ├── services/
│   │   ├── adapters/          # Media source providers (YouTube oEmbed, HTTP, Manifest)
│   │   ├── contracts/         # Service interfaces (engine, storage, repository)
│   │   ├── engine/            # Core download engine, fair scheduler, ranged downloader
│   │   ├── filesystem/        # Native and browser directory abstraction
│   │   ├── media/             # FFmpeg detection, format validation, template engine
│   │   ├── platform/          # Native platform bridge (notifications, wakelock, sharing)
│   │   └── repositories/      # SQLite & localStorage persistence with migrations
│   ├── state/                 # Zustand stores (downloads, settings, UI)
│   ├── tests/                 # Vitest test suites (16 suites, 86 tests)
│   └── utils/                 # Formatters, URL validator, retry backoff
└── src-tauri/                 # Tauri 2 native desktop and mobile shell configuration
```
