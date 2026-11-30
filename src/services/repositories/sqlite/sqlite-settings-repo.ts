import type { SettingsRepository } from '../../contracts/settings-repository'
import { AppSettingsSchema, DEFAULT_SETTINGS, type AppSettings } from '@/domain/models/settings'
import type { ISqliteDatabase } from './sqlite-connection'
import { runMigrations } from './migration-runner'

const SETTINGS_KEY = 'app_settings_v1'

export class SQLiteSettingsRepository implements SettingsRepository {
  private db: ISqliteDatabase

  constructor(db: ISqliteDatabase) {
    this.db = db
    runMigrations(this.db)
  }

  public async loadSettings(): Promise<AppSettings> {
    try {
      const row = this.db
        .prepare('SELECT value_json FROM app_settings WHERE key = ?')
        .get(SETTINGS_KEY) as { value_json: string } | undefined

      if (!row || !row.value_json) {
        return DEFAULT_SETTINGS
      }

      const parsed = JSON.parse(row.value_json)
      const validated = AppSettingsSchema.safeParse(parsed)
      if (validated.success) {
        return validated.data
      }

      return DEFAULT_SETTINGS
    } catch {
      return DEFAULT_SETTINGS
    }
  }

  public async saveSettings(settings: AppSettings): Promise<void> {
    const validated = AppSettingsSchema.parse(settings)
    const json = JSON.stringify(validated)

    this.db
      .prepare(`
        INSERT INTO app_settings (key, value_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value_json = excluded.value_json,
          updated_at = excluded.updated_at
      `)
      .run(SETTINGS_KEY, json, new Date().toISOString())
  }

  public async resetDefaults(): Promise<AppSettings> {
    await this.saveSettings(DEFAULT_SETTINGS)
    return DEFAULT_SETTINGS
  }

  public async resetToDefaults(): Promise<AppSettings> {
    return this.resetDefaults()
  }
}
