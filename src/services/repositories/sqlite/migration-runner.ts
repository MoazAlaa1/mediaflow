import type { ISqliteDatabase } from './sqlite-connection'

export interface Migration {
  version: number
  name: string
  up(db: ISqliteDatabase): void
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_initial_schema',
    up(db: ISqliteDatabase): void {
      db.exec(`
        CREATE TABLE IF NOT EXISTS download_jobs (
          id TEXT PRIMARY KEY,
          url TEXT NOT NULL,
          title TEXT NOT NULL,
          author TEXT NOT NULL,
          status TEXT NOT NULL,
          format TEXT NOT NULL,
          quality TEXT NOT NULL,
          output_path TEXT,
          downloaded_bytes INTEGER NOT NULL DEFAULT 0,
          total_bytes INTEGER,
          can_resume INTEGER NOT NULL DEFAULT 0,
          playlist_id TEXT,
          playlist_index INTEGER,
          metadata_json TEXT NOT NULL,
          options_json TEXT NOT NULL,
          error_json TEXT,
          created_at TEXT NOT NULL,
          started_at TEXT,
          completed_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_jobs_status ON download_jobs(status);
        CREATE INDEX IF NOT EXISTS idx_jobs_playlist ON download_jobs(playlist_id);

        CREATE TABLE IF NOT EXISTS playlists (
          id TEXT PRIMARY KEY,
          url TEXT NOT NULL,
          title TEXT NOT NULL,
          author TEXT NOT NULL,
          item_count INTEGER NOT NULL,
          status TEXT NOT NULL,
          options_json TEXT NOT NULL,
          items_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `)
    },
  },
  {
    version: 2,
    name: '002_performance_and_audit_fields',
    up(db: ISqliteDatabase): void {
      db.exec(`
        ALTER TABLE download_jobs ADD COLUMN provider TEXT DEFAULT 'generic';
        ALTER TABLE download_jobs ADD COLUMN retry_count INTEGER DEFAULT 0;
        ALTER TABLE download_jobs ADD COLUMN is_segmented INTEGER DEFAULT 0;
        ALTER TABLE download_jobs ADD COLUMN last_error_code TEXT;
        ALTER TABLE download_jobs ADD COLUMN checksum TEXT;
      `)
    },
  },
]

export function runMigrations(db: ISqliteDatabase): void {
  // Ensure schema_migrations table exists
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `)

  const rows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>
  const appliedVersions = new Set(rows.map((r) => r.version))

  for (const migration of MIGRATIONS) {
    if (!appliedVersions.has(migration.version)) {
      db.transaction(() => {
        migration.up(db)
        const stmt = db.prepare(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        )
        stmt.run(migration.version, migration.name, new Date().toISOString())
      })
    }
  }
}

export function getAppliedMigrations(
  db: ISqliteDatabase,
): Array<{ version: number; name: string; applied_at: string }> {
  try {
    return db
      .prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC')
      .all() as Array<{ version: number; name: string; applied_at: string }>
  } catch {
    return []
  }
}
