import type { DownloadProgress, DownloadStatus } from './download-job'
import type { StructuredError } from './errors'
import type { PlaylistProgress } from './playlist-job'

export type DownloadEventType =
  | 'job_progress'
  | 'job_status_change'
  | 'playlist_progress'
  | 'diagnostic_log'

export interface BaseDownloadEvent {
  readonly id: string
  readonly seq: number
  readonly timestamp: string
  readonly type: DownloadEventType
}

export interface JobProgressEvent extends BaseDownloadEvent {
  readonly type: 'job_progress'
  readonly jobId: string
  readonly progress: DownloadProgress
}

export interface JobStatusChangeEvent extends BaseDownloadEvent {
  readonly type: 'job_status_change'
  readonly jobId: string
  readonly status: DownloadStatus
  readonly error?: StructuredError | null
  readonly outputPath?: string | null
}

export interface PlaylistProgressEvent extends BaseDownloadEvent {
  readonly type: 'playlist_progress'
  readonly playlistId: string
  readonly progress: PlaylistProgress
}

export interface DiagnosticLogEvent extends BaseDownloadEvent {
  readonly type: 'diagnostic_log'
  readonly level: 'info' | 'warn' | 'error' | 'debug'
  readonly context: string
  readonly message: string
  readonly details?: Record<string, unknown>
}

export type DownloadEvent =
  | JobProgressEvent
  | JobStatusChangeEvent
  | PlaylistProgressEvent
  | DiagnosticLogEvent
