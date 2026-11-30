import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createSqliteDatabase, type ISqliteDatabase } from '@/services/repositories/sqlite/sqlite-connection'
import { getAppliedMigrations } from '@/services/repositories/sqlite/migration-runner'
import { SQLiteQueueRepository } from '@/services/repositories/sqlite/sqlite-queue-repo'
import { SQLiteSettingsRepository } from '@/services/repositories/sqlite/sqlite-settings-repo'
import type { DownloadJob } from '@/domain/models/download-job'
import type { PlaylistJob } from '@/domain/models/playlist-job'
import { DEFAULT_DOWNLOAD_OPTIONS } from '@/domain/models/download-options'
import { DEFAULT_SETTINGS } from '@/domain/models/settings'

describe('SQLite Repository & Migrations (Integration)', () => {
  let db: ISqliteDatabase | null = null

  beforeEach(async () => {
    db = await createSqliteDatabase(':memory:')
  })

  afterEach(() => {
    db?.close()
  })

  it('runs initial migrations and records them in schema_migrations', async () => {
    if (!db) return
    const queueRepo = new SQLiteQueueRepository(db)
    expect(queueRepo).toBeDefined()

    const migrations = getAppliedMigrations(db)
    expect(migrations.length).toBeGreaterThanOrEqual(1)
    expect(migrations[0].version).toBe(1)
    expect(migrations[0].name).toBe('001_initial_schema')
  })

  it('persists and retrieves download jobs with accurate schema mapping', async () => {
    if (!db) return
    const repo = new SQLiteQueueRepository(db)

    const sampleJob: DownloadJob = {
      id: 'job-sqlite-1',
      url: 'https://example.com/stream.mp4',
      metadata: {
        id: 'meta-1',
        title: 'High Performance SQLite Stream',
        author: 'Data Arch',
        durationSeconds: 120,
        thumbnailUrl: 'https://example.com/thumb.jpg',
        sourceUrl: 'https://example.com/stream.mp4',
        provider: 'generic',
        isPlaylist: false,
        availableFormats: [],
      },
      options: DEFAULT_DOWNLOAD_OPTIONS,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 50 * 1024 * 1024,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      canResume: true,
      playlistId: null,
      playlistIndex: null,
    }

    await repo.saveJobs([sampleJob])
    const loaded = await repo.loadJobs()

    expect(loaded.length).toBe(1)
    expect(loaded[0].id).toBe('job-sqlite-1')
    expect(loaded[0].metadata.title).toBe('High Performance SQLite Stream')
    expect(loaded[0].canResume).toBe(true)
  })

  it('recovers safely after application restart distinguishing resumable from non-resumable transfers', async () => {
    if (!db) return
    const repo = new SQLiteQueueRepository(db)

    const resumableActiveJob: DownloadJob = {
      id: 'job-active-resumable',
      url: 'https://example.com/part1.mp4',
      metadata: {
        id: 'm-1',
        title: 'Resumable Job',
        author: 'Host',
        durationSeconds: 60,
        thumbnailUrl: '',
        sourceUrl: 'https://example.com/part1.mp4',
        provider: 'generic',
        isPlaylist: false,
        availableFormats: [],
      },
      options: DEFAULT_DOWNLOAD_OPTIONS,
      status: 'downloading',
      progress: {
        percent: 40,
        downloadedBytes: 4000,
        totalBytes: 10000,
        speedBytesPerSec: 500, // volatile
        etaSeconds: 12, // volatile
        currentStage: 'Downloading chunks',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: new Date().toISOString(),
      completedAt: null,
      outputPath: null,
      canResume: true,
      playlistId: null,
      playlistIndex: null,
    }

    const nonResumableActiveJob: DownloadJob = {
      ...resumableActiveJob,
      id: 'job-active-non-resumable',
      metadata: {
        ...resumableActiveJob.metadata,
        title: 'Non Resumable Job',
      },
      canResume: false,
    }

    await repo.saveJobs([resumableActiveJob, nonResumableActiveJob])

    // Simulate application restart
    const restored = await repo.loadJobs()

    const restoredResumable = restored.find((j) => j.id === 'job-active-resumable')
    const restoredNonResumable = restored.find((j) => j.id === 'job-active-non-resumable')

    expect(restoredResumable).toBeDefined()
    expect(restoredResumable?.status).toBe('paused')
    expect(restoredResumable?.canResume).toBe(true)
    expect(restoredResumable?.progress.speedBytesPerSec).toBe(0) // volatile speed cleared
    expect(restoredResumable?.progress.etaSeconds).toBeNull() // volatile eta cleared
    expect(restoredResumable?.progress.currentStage).toContain('Resumable')

    expect(restoredNonResumable).toBeDefined()
    expect(restoredNonResumable?.status).toBe('paused')
    expect(restoredNonResumable?.canResume).toBe(false)
    expect(restoredNonResumable?.progress.currentStage).toContain('Restart required')
  })

  it('persists and restores playlists', async () => {
    if (!db) return
    const repo = new SQLiteQueueRepository(db)

    const samplePlaylist: PlaylistJob = {
      id: 'pl-sql-1',
      playlistUrl: 'https://example.com/feed.json',
      title: 'Architecture Series',
      author: 'Tech Media',
      itemCount: 2,
      items: [
        {
          id: 'item-1',
          index: 1,
          title: 'Ep 1',
          author: 'Tech Media',
          durationSeconds: 100,
          thumbnailUrl: '',
          sourceUrl: 'https://example.com/ep1.mp4',
          status: 'completed',
          progress: {
            percent: 100,
            downloadedBytes: 100,
            totalBytes: 100,
            speedBytesPerSec: 0,
            etaSeconds: 0,
            currentStage: 'Done',
          },
          jobId: 'job-ep1',
        },
        {
          id: 'item-2',
          index: 2,
          title: 'Ep 2',
          author: 'Tech Media',
          durationSeconds: 100,
          thumbnailUrl: '',
          sourceUrl: 'https://example.com/ep2.mp4',
          status: 'queued',
          progress: {
            percent: 0,
            downloadedBytes: 0,
            totalBytes: 100,
            speedBytesPerSec: 0,
            etaSeconds: null,
            currentStage: 'Queued',
          },
          jobId: 'job-ep2',
        },
      ],
      status: 'queued',
      createdAt: new Date().toISOString(),
      options: DEFAULT_DOWNLOAD_OPTIONS,
    }

    await repo.savePlaylists([samplePlaylist])
    const loadedPlaylists = await repo.loadPlaylists()

    expect(loadedPlaylists.length).toBe(1)
    expect(loadedPlaylists[0].id).toBe('pl-sql-1')
    expect(loadedPlaylists[0].items.length).toBe(2)
    expect(loadedPlaylists[0].items[0].status).toBe('completed')

    await repo.clearAll()
    expect((await repo.loadJobs()).length).toBe(0)
    expect((await repo.loadPlaylists()).length).toBe(0)
  })

  it('persists and updates settings via SQLiteSettingsRepository', async () => {
    if (!db) return
    const settingsRepo = new SQLiteSettingsRepository(db)

    const initial = await settingsRepo.loadSettings()
    expect(initial.general.theme).toBe(DEFAULT_SETTINGS.general.theme)

    const updated = {
      ...initial,
      general: { ...initial.general, theme: 'light' as const },
      performance: { ...initial.performance, maxSimultaneousJobs: 5 },
    }

    await settingsRepo.saveSettings(updated)
    const reloaded = await settingsRepo.loadSettings()
    expect(reloaded.general.theme).toBe('light')
    expect(reloaded.performance.maxSimultaneousJobs).toBe(5)

    await settingsRepo.resetToDefaults()
    const reset = await settingsRepo.loadSettings()
    expect(reset.performance.maxSimultaneousJobs).toBe(DEFAULT_SETTINGS.performance.maxSimultaneousJobs)
  })
})
