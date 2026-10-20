import { create } from 'zustand'
import {
  type AppSettings,
  DEFAULT_APP_SETTINGS,
  type ThemeMode,
} from '@/domain/models/settings'
import { services } from '@/services/service-container'

interface SettingsState {
  settings: AppSettings
  isLoaded: boolean
  activeTheme: 'dark' | 'light'

  initSettings: () => Promise<void>
  updateSettings: (updater: (prev: AppSettings) => AppSettings) => Promise<void>
  setTheme: (theme: ThemeMode) => Promise<void>
  resetDefaults: () => Promise<void>
}

function resolveActiveTheme(theme: ThemeMode): 'dark' | 'light' {
  if (theme === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }
    return 'dark'
  }
  return theme
}

function applyThemeToDOM(activeTheme: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (activeTheme === 'light') {
    root.classList.add('light')
    root.classList.remove('dark')
  } else {
    root.classList.add('dark')
    root.classList.remove('light')
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_APP_SETTINGS,
  isLoaded: false,
  activeTheme: 'dark',

  initSettings: async () => {
    const loaded = await services.settingsRepo.loadSettings()
    const active = resolveActiveTheme(loaded.general.theme)
    applyThemeToDOM(active)

    // Listen for system theme changes if set to system
    if (typeof window !== 'undefined' && window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
        if (get().settings.general.theme === 'system') {
          const newActive = e.matches ? 'dark' : 'light'
          applyThemeToDOM(newActive)
          set({ activeTheme: newActive })
        }
      })
    }

    set({ settings: loaded, isLoaded: true, activeTheme: active })
  },

  updateSettings: async (updater) => {
    const prev = get().settings
    const updated = updater(prev)
    const active = resolveActiveTheme(updated.general.theme)
    applyThemeToDOM(active)

    set({ settings: updated, activeTheme: active })
    await services.settingsRepo.saveSettings(updated)
  },

  setTheme: async (theme: ThemeMode) => {
    await get().updateSettings((prev) => ({
      ...prev,
      general: {
        ...prev.general,
        theme,
      },
    }))
  },

  resetDefaults: async () => {
    const defaulted = await services.settingsRepo.resetDefaults()
    const active = resolveActiveTheme(defaulted.general.theme)
    applyThemeToDOM(active)
    set({ settings: defaulted, activeTheme: active })
  },
}))
