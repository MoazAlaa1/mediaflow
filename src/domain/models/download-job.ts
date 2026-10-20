import type { DownloadOptions } from './download-options'
import type { StructuredError } from './errors'

export type DownloadStatus =
  | 'queued'
  | 'analyzing'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'canceled'

export type MediaFormat = 'mp4' | 'mkv' | 'webm' | 'mp3' | 'm4a' | 'flac' | 'opus'

export type QualityPreset =
  | 'best'
  | '2160p'
  | '1440p'
  | '1080p'
  | '720p'
  | '480p'
  | '360p'
  | '320kbps'
  | '256kbps'
  | '128kbps'

export type MediaType = 'video' | 'audio'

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
  playlistId: string | null
  playlistIndex: number | null
}
