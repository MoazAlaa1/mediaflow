import type { DownloadQueueRepository } from '../../contracts/queue-repository'
import type { DownloadJob, DownloadProgress, DownloadStatus } from '@/domain/models/download-job'
import type { PlaylistJob } from '@/domain/models/playlist-job'
import type { ISqliteDatabase } from './sqlite-connection'
import { runMigrations } from './migration-runner'

interface DbJobRow {
  id: string
  url: string
  title: string
  author: string
  status: string
  format: string
  quality: string
  output_path: string | null
  downloaded_bytes: number
  total_bytes: number | null
  can_resume: number
  playlist_id: string | null
  playlist_index: number | null
  metadata_json: string
  options_json: string
  error_json: string | null
  created_at: string
  started_at: string | null
  completed_at: string | null
  provider?: string
  retry_count?: number
  is_segmented?: number
  last_error_code?: string | null
  checksum?: string | null
}

interface DbPlaylistRow {
  id: string
  url: string
  title: string
  author: string
  item_count: number
  status: string
  options_json: string
  items_json: string
  created_at: string
}

export class SQLiteQueueRepository implements DownloadQueueRepository {
  private db: ISqliteDatabase

  constructor(db: ISqliteDatabase) {
    this.db = db
    runMigrations(this.db)
  }

  public async loadJobs(): Promise<DownloadJob[]> {
    const rows = this.db.prepare('SELECT * FROM download_jobs ORDER BY created_at DESC').all() as DbJobRow[]

    return rows.map((row) => {
      const metadata = JSON.parse(row.metadata_json)
      const options = JSON.parse(row.options_json)
      const error = row.error_json ? JSON.parse(row.error_json) : null
      const isResumable = Boolean(row.can_resume)

      // Application restart recovery:
      // If job was actively downloading when app was closed, differentiate resumable from non-resumable
      let status: DownloadStatus = row.status as DownloadStatus
      let stage = 'Restored from database'

      if (status === 'downloading') {
        status = 'paused'
        stage = isResumable ? 'Paused (Resumable)' : 'Paused (Restart required)'
      } else if (status === 'queued') {
        stage = 'Pending in queue'
      } else if (status === 'completed') {
        stage = 'Completed'
      }

      const percent =
        row.total_bytes && row.total_bytes > 0
          ? Math.min(100, Math.round((row.downloaded_bytes / row.total_bytes) * 100))
          : status === 'completed'
            ? 100
            : 0

      const progress: DownloadProgress = {
        percent,
        downloadedBytes: row.downloaded_bytes,
        totalBytes: row.total_bytes,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: stage,
      }

      return {
        id: row.id,
        url: row.url,
        metadata,
        options,
        status,
        progress,
        error,
        createdAt: row.created_at,
        startedAt: row.started_at,
        completedAt: row.completed_at,
        outputPath: row.output_path,
        canResume: isResumable,
        retryCount: row.retry_count ?? 0,
        checksum: row.checksum ?? null,
        playlistId: row.playlist_id,
        playlistIndex: row.playlist_index,
      }
    })
  }

  public async saveJobs(jobs: DownloadJob[]): Promise<void> {
    this.db.transaction(() => {
      const upsertStmt = this.db.prepare(`
        INSERT INTO download_jobs (
          id, url, title, author, status, format, quality, output_path,
          downloaded_bytes, total_bytes, can_resume, playlist_id, playlist_index,
          metadata_json, options_json, error_json, created_at, started_at, completed_at,
          provider, retry_count, is_segmented, last_error_code, checksum
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?
        )
        ON CONFLICT(id) DO UPDATE SET
          url = excluded.url,
          title = excluded.title,
          author = excluded.author,
          status = excluded.status,
          format = excluded.format,
          quality = excluded.quality,
          output_path = excluded.output_path,
          downloaded_bytes = excluded.downloaded_bytes,
          total_bytes = excluded.total_bytes,
          can_resume = excluded.can_resume,
          playlist_id = excluded.playlist_id,
          playlist_index = excluded.playlist_index,
          metadata_json = excluded.metadata_json,
          options_json = excluded.options_json,
          error_json = excluded.error_json,
          started_at = excluded.started_at,
          completed_at = excluded.completed_at,
          provider = excluded.provider,
          retry_count = excluded.retry_count,
          is_segmented = excluded.is_segmented,
          last_error_code = excluded.last_error_code,
          checksum = excluded.checksum
      `)

      for (const job of jobs) {
        upsertStmt.run(
          job.id,
          job.url,
          job.metadata.title,
          job.metadata.author,
          job.status,
          job.options.format,
          job.options.quality,
          job.outputPath || null,
          job.progress.downloadedBytes || 0,
          job.progress.totalBytes ?? null,
          job.canResume ? 1 : 0,
          job.playlistId || null,
          job.playlistIndex || null,
          JSON.stringify(job.metadata),
          JSON.stringify(job.options),
          job.error ? JSON.stringify(job.error) : null,
          job.createdAt,
          job.startedAt || null,
          job.completedAt || null,
          job.metadata.provider || 'generic',
          job.retryCount || 0,
          (job.options.perJobConnections || 1) > 1 ? 1 : 0,
          job.error?.code || null,
          job.checksum || null,
        )
      }

      // Delete jobs no longer in queue
      if (jobs.length > 0) {
        const placeholders = jobs.map(() => '?').join(',')
        const ids = jobs.map((j) => j.id)
        this.db.prepare(`DELETE FROM download_jobs WHERE id NOT IN (${placeholders})`).run(...ids)
      } else {
        this.db.exec('DELETE FROM download_jobs')
      }
    })
  }

  public async loadPlaylists(): Promise<PlaylistJob[]> {
    const rows = this.db.prepare('SELECT * FROM playlists ORDER BY created_at DESC').all() as DbPlaylistRow[]

    return rows.map((row) => ({
      id: row.id,
      playlistUrl: row.url,
      title: row.title,
      author: row.author,
      itemCount: row.item_count,
      items: JSON.parse(row.items_json),
      status: row.status as any,
      createdAt: row.created_at,
      options: JSON.parse(row.options_json),
    }))
  }

  public async savePlaylists(playlists: PlaylistJob[]): Promise<void> {
    this.db.transaction(() => {
      const upsertStmt = this.db.prepare(`
        INSERT INTO playlists (
          id, url, title, author, item_count, status, options_json, items_json, created_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
        ON CONFLICT(id) DO UPDATE SET
          url = excluded.url,
          title = excluded.title,
          author = excluded.author,
          item_count = excluded.item_count,
          status = excluded.status,
          options_json = excluded.options_json,
          items_json = excluded.items_json
      `)

      for (const pl of playlists) {
        upsertStmt.run(
          pl.id,
          pl.playlistUrl,
          pl.title,
          pl.author,
          pl.itemCount,
          pl.status,
          JSON.stringify(pl.options),
          JSON.stringify(pl.items),
          pl.createdAt,
        )
      }

      if (playlists.length > 0) {
        const placeholders = playlists.map(() => '?').join(',')
        const ids = playlists.map((p) => p.id)
        this.db.prepare(`DELETE FROM playlists WHERE id NOT IN (${placeholders})`).run(...ids)
      } else {
        this.db.exec('DELETE FROM playlists')
      }
    })
  }

  public async clearAll(): Promise<void> {
    this.db.transaction(() => {
      this.db.exec('DELETE FROM download_jobs')
      this.db.exec('DELETE FROM playlists')
    })
  }
}
