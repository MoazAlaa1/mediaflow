import type { DownloadOptions } from '@/domain/models/download-options'
import type { DownloadProgress, DownloadStatus } from '@/domain/models/download-job'

export interface PlaylistItem {
  id: string
  index: number
  title: string
  author: string
  durationSeconds: number
  thumbnailUrl: string
  sourceUrl: string
  status: DownloadStatus
  progress: DownloadProgress
  jobId: string
  estimatedSizeBytes?: number
}

export interface PlaylistProgress {
  completedItemsCount: number
  totalItemsCount: number
  itemsPercentage: number // (completedItemsCount / totalItemsCount) * 100
  downloadedBytes: number
  totalBytes: number | null // null if some items have unknown sizes
  weightedBytePercentage: number | null // based on byte proportions
  aggregateSpeedBytesPerSec: number
  aggregateEtaSeconds: number | null
}

export interface PlaylistJob {
  id: string
  playlistUrl: string
  title: string
  author: string
  itemCount: number
  items: PlaylistItem[]
  status: DownloadStatus
  createdAt: string
  options: DownloadOptions
}
