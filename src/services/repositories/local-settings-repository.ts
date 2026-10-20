import {
  type AppSettings,
  AppSettingsSchema,
  DEFAULT_APP_SETTINGS,
} from '@/domain/models/settings'
import type { SettingsRepository } from '../contracts/settings-repository'

const SETTINGS_STORAGE_KEY = 'yt_media_downloader_settings_v1'

export class LocalStorageSettingsRepository implements SettingsRepository {
  public async loadSettings(): Promise<AppSettings> {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
      if (!raw) {
        return DEFAULT_APP_SETTINGS
      }

      const parsed = JSON.parse(raw)
      const validation = AppSettingsSchema.safeParse(parsed)
      if (validation.success) {
        return validation.data
      }

      console.warn('Invalid stored settings, falling back to defaults:', validation.error)
      return DEFAULT_APP_SETTINGS
    } catch (err) {
      console.error('Failed to load settings from localStorage:', err)
      return DEFAULT_APP_SETTINGS
    }
  }

  public async saveSettings(settings: AppSettings): Promise<void> {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
    } catch (err) {
      console.error('Failed to save settings to localStorage:', err)
    }
  }

  public async resetDefaults(): Promise<AppSettings> {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(DEFAULT_APP_SETTINGS))
    } catch (err) {
      console.error('Failed to reset default settings in localStorage:', err)
    }
    return DEFAULT_APP_SETTINGS
  }
}
