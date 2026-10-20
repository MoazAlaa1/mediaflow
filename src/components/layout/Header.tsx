import * as React from 'react'
import { HardDriveDownload, Menu, X, Sun, Moon } from 'lucide-react'
import { useUIStore } from '@/state/ui-store'
import { useSettingsStore } from '@/state/settings-store'

export const Header: React.FC = () => {
  const mobileNavOpen = useUIStore((state) => state.mobileNavOpen)
  const setMobileNavOpen = useUIStore((state) => state.setMobileNavOpen)
  const settings = useSettingsStore((state) => state.settings)
  const setTheme = useSettingsStore((state) => state.setTheme)

  const toggleTheme = () => {
    setTheme(settings.general.theme === 'dark' ? 'light' : 'dark')
  }

  return (
    <header className="md:hidden h-14 px-4 bg-slate-950/80 border-b border-slate-800/80 flex items-center justify-between sticky top-0 z-30 backdrop-blur-md select-none light:bg-white light:border-slate-200">
      <div className="flex items-center gap-2.5">
        <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center text-white shadow-sm">
          <HardDriveDownload className="w-4 h-4" />
        </div>
        <span className="font-bold text-sm tracking-tight text-slate-100 light:text-slate-900">
          MediaFlow
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          onClick={toggleTheme}
          className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-slate-100 light:border-slate-300 light:text-slate-600"
          aria-label="Toggle dark/light theme"
        >
          {settings.general.theme === 'dark' ? (
            <Moon className="w-4 h-4 text-cyan-400" />
          ) : (
            <Sun className="w-4 h-4 text-amber-500" />
          )}
        </button>

        <button
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
          className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-slate-100 light:border-slate-300 light:text-slate-600"
          aria-label="Toggle mobile drawer"
        >
          {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>
    </header>
  )
}
