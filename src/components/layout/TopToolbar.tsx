import * as React from 'react'
import {
  Search,
  Pause,
  Play,
  Trash2,
  Sun,
  Moon,
  Laptop,
  Command,
  Radio,
} from 'lucide-react'
import { useUIStore, type NavigationTab } from '@/state/ui-store'
import { useDownloadStore } from '@/state/download-store'
import { useSettingsStore } from '@/state/settings-store'
import { Button } from '@/components/common/Button'
import { services } from '@/services/service-container'

export const TopToolbar: React.FC = () => {
  const activeTab = useUIStore((state) => state.activeTab)
  const globalSearch = useUIStore((state) => state.globalSearch)
  const setGlobalSearch = useUIStore((state) => state.setGlobalSearch)
  const setShortcutsModalOpen = useUIStore((state) => state.setShortcutsModalOpen)

  const settings = useSettingsStore((state) => state.settings)
  const setTheme = useSettingsStore((state) => state.setTheme)

  const jobs = useDownloadStore((state) => state.jobs)
  const pauseAll = useDownloadStore((state) => state.pauseAll)
  const resumeAll = useDownloadStore((state) => state.resumeAll)
  const clearCompleted = useDownloadStore((state) => state.clearCompleted)

  const downloadingCount = jobs.filter((j) => j.status === 'downloading').length
  const completedCount = jobs.filter((j) => j.status === 'completed').length

  const titles: Record<NavigationTab, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'Dashboard',
      subtitle: 'Analyze media URLs and start downloads',
    },
    downloads: {
      title: 'Active Downloads',
      subtitle: 'Monitor streams, speed, and real-time progress',
    },
    queue: {
      title: 'Download Queue',
      subtitle: 'Manage queue priorities and concurrent jobs',
    },
    completed: {
      title: 'Completed History',
      subtitle: 'Browse and open finished media files',
    },
    settings: {
      title: 'Preferences & Settings',
      subtitle: 'Configure output folders, formats, and engine behavior',
    },
    about: {
      title: 'About MediaFlow',
      subtitle: 'Architecture, platform capabilities, and license',
    },
  }

  const currentMeta = titles[activeTab] || titles.dashboard

  const cycleTheme = () => {
    const current = settings.general.theme
    if (current === 'dark') setTheme('light')
    else if (current === 'light') setTheme('system')
    else setTheme('dark')
  }

  const themeIcon =
    settings.general.theme === 'dark' ? (
      <Moon className="w-4 h-4 text-cyan-400" />
    ) : settings.general.theme === 'light' ? (
      <Sun className="w-4 h-4 text-amber-500" />
    ) : (
      <Laptop className="w-4 h-4 text-indigo-400" />
    )

  return (
    <header className="h-16 px-4 sm:px-6 border-b border-slate-800/80 bg-slate-950/40 backdrop-blur-md flex items-center justify-between gap-4 select-none light:bg-white light:border-slate-200">
      {/* Title & Subtitle */}
      <div className="flex flex-col min-w-0">
        <h1 className="text-sm sm:text-base font-semibold text-slate-100 truncate light:text-slate-900">
          {currentMeta.title}
        </h1>
        <p className="hidden sm:block text-[11px] text-slate-400 truncate light:text-slate-500">
          {currentMeta.subtitle}
        </p>
      </div>

      {/* Center Search Input */}
      <div className="hidden lg:flex items-center relative max-w-xs w-full">
        <Search className="w-3.5 h-3.5 absolute left-3 text-slate-500 pointer-events-none" />
        <input
          type="text"
          placeholder="Search jobs & titles... (Ctrl+K)"
          value={globalSearch}
          onChange={(e) => setGlobalSearch(e.target.value)}
          className="w-full text-xs bg-slate-900/80 border border-slate-700/60 rounded-lg pl-8 pr-3 py-1.5 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 light:bg-slate-100 light:border-slate-300 light:text-slate-900"
        />
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Global Pause / Resume */}
        {downloadingCount > 0 ? (
          <Button
            variant="outline"
            size="sm"
            onClick={pauseAll}
            leftIcon={<Pause className="w-3.5 h-3.5 text-amber-400" />}
            title="Pause all running downloads"
          >
            <span className="hidden sm:inline">Pause All</span>
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={resumeAll}
            leftIcon={<Play className="w-3.5 h-3.5 text-emerald-400" />}
            title="Resume queued downloads"
          >
            <span className="hidden sm:inline">Resume All</span>
          </Button>
        )}

        {/* Clear Completed */}
        {completedCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearCompleted}
            leftIcon={<Trash2 className="w-3.5 h-3.5 text-slate-400" />}
            title="Clear completed downloads from view"
          >
            <span className="hidden md:inline">Clear Done</span>
          </Button>
        )}

        {/* Platform Status Pill */}
        <div
          className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] text-slate-400 font-mono light:bg-slate-100 light:border-slate-300 light:text-slate-600"
          title={
            services.fsService.isNative
              ? 'Tauri 2 Native Desktop Bridge active'
              : 'Web Preview Mode (Native Bridge Ready)'
          }
        >
          <Radio
            className={`w-2.5 h-2.5 ${services.fsService.isNative ? 'text-emerald-400 animate-pulse' : 'text-cyan-400'}`}
          />
          <span>{services.fsService.isNative ? 'Tauri 2 Native' : 'Web Shell'}</span>
        </div>

        {/* Keyboard shortcuts trigger */}
        <button
          onClick={() => setShortcutsModalOpen(true)}
          className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-slate-100 hover:bg-slate-900 transition-colors light:border-slate-300 light:hover:bg-slate-100 light:text-slate-600"
          title="Keyboard shortcuts"
          aria-label="Keyboard shortcuts"
        >
          <Command className="w-4 h-4" />
        </button>

        {/* Theme Toggle */}
        <button
          onClick={cycleTheme}
          className="p-1.5 rounded-lg border border-slate-800 hover:bg-slate-900 transition-colors light:border-slate-300 light:hover:bg-slate-100"
          title={`Theme: ${settings.general.theme} (Click to toggle)`}
          aria-label="Toggle application theme"
        >
          {themeIcon}
        </button>
      </div>
    </header>
  )
}
