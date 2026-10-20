import type { DownloadJob, DownloadProgress, DownloadStatus } from '@/domain/models/download-job'
import type { StructuredError } from '@/domain/models/errors'

export type ProgressListener = (jobId: string, progress: DownloadProgress) => void
export type StatusListener = (jobId: string, status: DownloadStatus, error?: StructuredError | null) => void

export interface DownloadEngine {
  readonly isMock: boolean
  start(job: DownloadJob): Promise<void>
  pause(jobId: string): Promise<void>
  resume(jobId: string): Promise<void>
  cancel(jobId: string): Promise<void>
  retry(job: DownloadJob): Promise<void>
  onProgress(listener: ProgressListener): () => void
  onStatusChange(listener: StatusListener): () => void
  dispose(): void
}
