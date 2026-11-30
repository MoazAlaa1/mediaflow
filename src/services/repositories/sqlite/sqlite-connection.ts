export interface SqliteStatement {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint }
  all(...params: unknown[]): unknown[]
  get(...params: unknown[]): unknown
}

export interface ISqliteDatabase {
  exec(sql: string): void
  prepare(sql: string): SqliteStatement
  transaction<T>(fn: () => T): T
  close(): void
}

/**
 * Creates a SQLite database instance.
 * Uses node:sqlite in Node / test environments.
 */
export async function createSqliteDatabase(path = ':memory:'): Promise<ISqliteDatabase | null> {
  try {
    // Dynamic import to avoid breaking pure browser bundling
    if (typeof process !== 'undefined' && process.versions?.node) {
      const sqliteModule = await import('node:sqlite')
      const DatabaseSync = sqliteModule.DatabaseSync
      const db = new DatabaseSync(path)

      return {
        exec(sql: string): void {
          db.exec(sql)
        },
        prepare(sql: string): SqliteStatement {
          const stmt = db.prepare(sql)
          return {
            run(...params: unknown[]) {
              return stmt.run(...(params as any[]))
            },
            all(...params: unknown[]) {
              return stmt.all(...(params as any[]))
            },
            get(...params: unknown[]) {
              return stmt.get(...(params as any[]))
            },
          }
        },
        transaction<T>(fn: () => T): T {
          db.exec('BEGIN TRANSACTION')
          try {
            const result = fn()
            db.exec('COMMIT')
            return result
          } catch (err) {
            db.exec('ROLLBACK')
            throw err
          }
        },
        close(): void {
          db.close()
        },
      }
    }
  } catch (err) {
    console.warn('Native SQLite is not available in current runtime environment:', err)
  }

  return null
}
