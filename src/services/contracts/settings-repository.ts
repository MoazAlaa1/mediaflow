import type { AppSettings } from '@/domain/models/settings'

export interface SettingsRepository {
  loadSettings(): Promise<AppSettings>
  saveSettings(settings: AppSettings): Promise<void>
  resetDefaults(): Promise<AppSettings>
}
