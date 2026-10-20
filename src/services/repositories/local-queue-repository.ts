import type { DownloadJob } from '@/domain/models/download-job'
import type { PlaylistJob } from '@/domain/models/playlist-job'
import type { DownloadQueueRepository } from '../contracts/queue-repository'

const JOBS_STORAGE_KEY = 'yt_media_downloader_jobs_v1'
const PLAYLISTS_STORAGE_KEY = 'yt_media_downloader_playlists_v1'

export class LocalStorageQueueRepository implements DownloadQueueRepository {
  public async loadJobs(): Promise<DownloadJob[]> {
    try {
      const raw = localStorage.getItem(JOBS_STORAGE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch (err) {
      console.error('Failed to load jobs from localStorage:', err)
      return []
    }
  }

  public async saveJobs(jobs: DownloadJob[]): Promise<void> {
    try {
      // Do not store active volatile speed / eta in permanent storage; normalize state on save
      const normalized = jobs.map((job) => ({
        ...job,
        progress: {
          ...job.progress,
          speedBytesPerSec: 0,
          etaSeconds: null,
        },
        // Never claim a job can resume after restart unless backend supports it
        status:
          job.status === 'downloading'
            ? ('paused' as const)
            : job.status,
      }))
      localStorage.setItem(JOBS_STORAGE_KEY, JSON.stringify(normalized))
    } catch (err) {
      console.error('Failed to persist jobs to localStorage:', err)
    }
  }

  public async loadPlaylists(): Promise<PlaylistJob[]> {
    try {
      const raw = localStorage.getItem(PLAYLISTS_STORAGE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch (err) {
      console.error('Failed to load playlists from localStorage:', err)
      return []
    }
  }

  public async savePlaylists(playlists: PlaylistJob[]): Promise<void> {
    try {
      localStorage.setItem(PLAYLISTS_STORAGE_KEY, JSON.stringify(playlists))
    } catch (err) {
      console.error('Failed to persist playlists to localStorage:', err)
    }
  }

  public async clearAll(): Promise<void> {
    localStorage.removeItem(JOBS_STORAGE_KEY)
    localStorage.removeItem(PLAYLISTS_STORAGE_KEY)
  }
}
