import { describe, it, expect, beforeEach } from 'vitest'
import { useSettingsStore } from '@/state/settings-store'
import { DEFAULT_APP_SETTINGS, AppSettingsSchema } from '@/domain/models/settings'

describe('Settings Store', () => {
  beforeEach(async () => {
    localStorage.clear()
    await useSettingsStore.getState().resetDefaults()
  })

  it('initializes with valid default settings conforming to AppSettingsSchema', () => {
    const state = useSettingsStore.getState()
    const validation = AppSettingsSchema.safeParse(state.settings)
    expect(validation.success).toBe(true)
    expect(state.settings.general.theme).toBe('dark')
    expect(state.settings.performance.maxSimultaneousJobs).toBe(3)
  })

  it('updates nested settings persistently', async () => {
    const store = useSettingsStore.getState()
    await store.updateSettings((prev) => ({
      ...prev,
      downloads: {
        ...prev.downloads,
        defaultFolder: 'Custom/DownloadPath',
      },
      performance: {
        ...prev.performance,
        maxSimultaneousJobs: 5,
      },
    }))

    const updated = useSettingsStore.getState().settings
    expect(updated.downloads.defaultFolder).toBe('Custom/DownloadPath')
    expect(updated.performance.maxSimultaneousJobs).toBe(5)
  })

  it('switches themes and manages active theme', async () => {
    const store = useSettingsStore.getState()
    await store.setTheme('light')
    expect(useSettingsStore.getState().settings.general.theme).toBe('light')
    expect(useSettingsStore.getState().activeTheme).toBe('light')

    await store.setTheme('dark')
    expect(useSettingsStore.getState().settings.general.theme).toBe('dark')
    expect(useSettingsStore.getState().activeTheme).toBe('dark')
  })

  it('resets settings to default values', async () => {
    const store = useSettingsStore.getState()
    await store.updateSettings((prev) => ({
      ...prev,
      performance: {
        ...prev.performance,
        maxSimultaneousJobs: 10,
      },
    }))
    expect(useSettingsStore.getState().settings.performance.maxSimultaneousJobs).toBe(10)

    await store.resetDefaults()
    expect(useSettingsStore.getState().settings.performance.maxSimultaneousJobs).toBe(
      DEFAULT_APP_SETTINGS.performance.maxSimultaneousJobs,
    )
  })
})
