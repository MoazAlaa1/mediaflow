import type { DownloadOptions, MediaFormat, QualityPreset } from '@/domain/models/download-options'
import type { StructuredError } from '@/domain/models/errors'

export type DownloadStatus =
  | 'queued'
  | 'analyzing'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'canceled'

export interface MediaFormatOption {
  format: MediaFormat
  quality: QualityPreset
  resolution?: string
  fps?: number
  bitrateKbps?: number
  estimatedSizeBytes?: number
  hasAudio: boolean
  hasVideo: boolean
  container: string
}

export interface VideoMetadata {
  id: string
  title: string
  author: string
  durationSeconds: number
  thumbnailUrl: string
  sourceUrl: string
  provider: 'youtube' | 'generic' | 'mock'
  isPlaylist: boolean
  playlistId?: string
  availableFormats: MediaFormatOption[]
  description?: string
  viewCount?: number
  uploadDate?: string
}

export interface DownloadProgress {
  percent: number // 0 to 100
  downloadedBytes: number
  totalBytes: number | null // null when unknown (chunked / live)
  speedBytesPerSec: number
  etaSeconds: number | null // null when unknown or paused
  currentStage: string // e.g. "Analyzing streams", "Downloading video", "Merging audio", "Complete"
}

export interface DownloadJob {
  id: string
  url: string
  metadata: VideoMetadata
  options: DownloadOptions
  status: DownloadStatus
  progress: DownloadProgress
  error: StructuredError | null
  createdAt: string
  startedAt: string | null
  completedAt: string | null
  outputPath: string | null
  tempPath?: string | null
  canResume?: boolean
  retryCount?: number
  checksum?: string | null
  eventSeq?: number
  playlistId: string | null
  playlistIndex: number | null
}

