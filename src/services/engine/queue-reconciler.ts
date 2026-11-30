import type { DownloadJob, DownloadProgress } from '@/domain/models/download-job'
import type { FileStorageBackend } from './storage/storage-backend'
import type { FileSystemService } from '../contracts/filesystem-service'
import { DownloadDomainError } from '@/domain/models/errors'
import { formatBytes } from '@/utils/formatters'

export interface ReconciliationResult {
  reconciledJobs: DownloadJob[]
  recoveredResumableCount: number
  interruptedNonResumableCount: number
  missingFinalFilesCount: number
}

export interface CleanupResult {
  cleanedFilesCount: number
  freedBytes: number
}

/**
 * Reconciles persisted queue records with actual temporary (.part) and final files in storage.
 * Restores state accurately after crashes or unexpected application restarts.
 */
export async function reconcileQueueWithStorage(
  jobs: DownloadJob[],
  storage: FileStorageBackend,
): Promise<ReconciliationResult> {
  let recoveredResumableCount = 0
  let interruptedNonResumableCount = 0
  let missingFinalFilesCount = 0

  const reconciledJobs: DownloadJob[] = []

  for (const job of jobs) {
    let updatedJob = { ...job }
    const outputPath = job.outputPath

    // Case 1: Completed jobs - verify final file presence
    if (job.status === 'completed' && outputPath) {
      const exists = await storage.fileExists(outputPath)
      if (!exists) {
        missingFinalFilesCount++
        updatedJob = {
          ...updatedJob,
          progress: {
            ...updatedJob.progress,
            currentStage: 'Final file missing from disk',
          },
        }
      }
    }

    // Case 2: Interrupted in-flight transfers (downloading or analyzing)
    if (job.status === 'downloading' || job.status === 'analyzing') {
      const tempPath = outputPath ? `${outputPath}.part` : null
      let partExists = false
      let partSize = 0

      if (tempPath) {
        try {
          partExists = await storage.fileExists(tempPath)
          if (partExists) {
            partSize = await storage.getFileSize(tempPath)
          }
        } catch {
          partExists = false
        }
      }

      if (job.canResume && partExists && partSize > 0) {
        // Successfully recovered partial file!
        recoveredResumableCount++
        const percent =
          job.progress.totalBytes && job.progress.totalBytes > 0
            ? Math.min(99, Math.round((partSize / job.progress.totalBytes) * 100))
            : job.progress.percent

        const recoveredProgress: DownloadProgress = {
          percent,
          downloadedBytes: partSize,
          totalBytes: job.progress.totalBytes,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: `Paused (Recovered ${formatBytes(partSize)})`,
        }

        updatedJob = {
          ...updatedJob,
          status: 'paused',
          progress: recoveredProgress,
          error: null,
        }
      } else {
        // Cannot resume or partial file missing -> mark failed cleanly
        interruptedNonResumableCount++
        if (tempPath && partExists) {
          try {
            await storage.deleteFile(tempPath)
          } catch {
            // ignore
          }
        }

        const failedProgress: DownloadProgress = {
          percent: 0,
          downloadedBytes: 0,
          totalBytes: job.progress.totalBytes,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Interrupted during application restart',
        }

        updatedJob = {
          ...updatedJob,
          status: 'failed',
          progress: failedProgress,
          error: {
            code: 'ERR_INTERRUPTED',
            category: 'process',
            message: job.canResume
              ? 'Transfer was interrupted and temporary file was missing. Please retry.'
              : 'Transfer was interrupted and the media source does not support Range resumption. Please retry.',
            retryable: true,
            timestamp: new Date().toISOString(),
          },
        }
      }
    }

    reconciledJobs.push(updatedJob)
  }

  return {
    reconciledJobs,
    recoveredResumableCount,
    interruptedNonResumableCount,
    missingFinalFilesCount,
  }
}

/**
 * Validates available disk space before initiating download, leaving a 50MB safety cushion.
 */
export async function assertSufficientDiskSpace(
  requiredBytes: number | null | undefined,
  fsService: FileSystemService,
  targetPath?: string,
): Promise<void> {
  if (!requiredBytes || requiredBytes <= 0) {
    return
  }

  const safetyMargin = 50 * 1024 * 1024 // 50MB
  try {
    const stats = await fsService.checkStorageStats(targetPath)
    if (stats.freeBytes < requiredBytes + safetyMargin) {
      throw new DownloadDomainError(
        `Insufficient storage: Required ${formatBytes(requiredBytes)}, but only ${formatBytes(stats.freeBytes)} is available on drive.`,
        'filesystem',
        'ERR_INSUFFICIENT_DISK_SPACE',
        false,
      )
    }
  } catch (err) {
    if (err instanceof DownloadDomainError) {
      throw err
    }
    // Storage query not supported or failed non-critically; proceed
  }
}

/**
 * Scans storage backend and removes stale, orphaned temporary files (.part)
 * not referenced by any active or paused jobs.
 */
export async function cleanupOrphanedTempFiles(
  storage: FileStorageBackend,
  activeJobs: DownloadJob[],
): Promise<CleanupResult> {
  if (!('listFiles' in storage) || typeof (storage as any).listFiles !== 'function') {
    return { cleanedFilesCount: 0, freedBytes: 0 }
  }

  const validTempPaths = new Set(
    activeJobs
      .filter((j) => j.status === 'downloading' || j.status === 'paused' || j.status === 'analyzing')
      .map((j) => (j.outputPath ? `${j.outputPath}.part` : null))
      .filter(Boolean),
  )

  const allFiles: string[] = (storage as any).listFiles()
  const partFiles = allFiles.filter((f) => f.endsWith('.part'))

  let cleanedFilesCount = 0
  let freedBytes = 0

  for (const partPath of partFiles) {
    if (!validTempPaths.has(partPath)) {
      try {
        const size = await storage.getFileSize(partPath)
        await storage.deleteFile(partPath)
        cleanedFilesCount++
        freedBytes += size
      } catch {
        // ignore
      }
    }
  }

  return {
    cleanedFilesCount,
    freedBytes,
  }
}
