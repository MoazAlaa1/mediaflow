import type { DownloadJob } from '@/domain/models/download-job'
import type { PlaylistJob } from '@/domain/models/playlist-job'

export interface DownloadQueueRepository {
  loadJobs(): Promise<DownloadJob[]>
  saveJobs(jobs: DownloadJob[]): Promise<void>
  loadPlaylists(): Promise<PlaylistJob[]>
  savePlaylists(playlists: PlaylistJob[]): Promise<void>
  clearAll(): Promise<void>
}
