import type { DownloadJob, DownloadProgress, DownloadStatus } from '@/domain/models/download-job'
import type { StructuredError } from '@/domain/models/errors'
import type { DownloadEngine, ProgressListener, StatusListener } from '../contracts/download-engine'

interface ActiveSimulation {
  job: DownloadJob
  currentBytes: number
  totalBytes: number
  intervalId: ReturnType<typeof setInterval>
}

export class SimulatedDownloadEngine implements DownloadEngine {
  public readonly isMock = true
  private activeSimulations = new Map<string, ActiveSimulation>()
  private progressListeners = new Set<ProgressListener>()
  private statusListeners = new Set<StatusListener>()

  public async start(job: DownloadJob): Promise<void> {
    if (this.activeSimulations.has(job.id)) {
      return
    }

    const totalBytes =
      job.progress.totalBytes ||
      job.options.quality === '2160p'
        ? 650 * 1024 * 1024
        : job.options.quality === '1080p'
          ? 220 * 1024 * 1024
          : 80 * 1024 * 1024

    let currentBytes = job.progress.downloadedBytes || 0

    this.notifyStatus(job.id, 'downloading')

    const intervalId = setInterval(() => {
      // Realistic simulation: variable chunk speed between 2.5 MB/s and 7.5 MB/s
      const chunkSpeedBytesPerSec = (2.5 + Math.random() * 5.0) * 1024 * 1024
      const tickDurationSec = 0.25 // every 250ms
      const chunkBytes = Math.round(chunkSpeedBytesPerSec * tickDurationSec)

      currentBytes = Math.min(totalBytes, currentBytes + chunkBytes)
      const percent = Math.min(100, Math.round((currentBytes / totalBytes) * 100))
      const remainingBytes = Math.max(0, totalBytes - currentBytes)
      const etaSeconds = chunkSpeedBytesPerSec > 0 ? Math.ceil(remainingBytes / chunkSpeedBytesPerSec) : 0

      let currentStage = 'Downloading stream'
      if (percent < 5) {
        currentStage = 'Negotiating connection & handshake'
      } else if (percent < 90) {
        currentStage = `Downloading media chunks (${percent}%)`
      } else if (percent < 99) {
        currentStage = 'Merging video & audio streams into container'
      } else {
        currentStage = 'Finalizing file & metadata injection'
      }

      const progressUpdate: DownloadProgress = {
        percent,
        downloadedBytes: currentBytes,
        totalBytes,
        speedBytesPerSec: Math.round(chunkSpeedBytesPerSec),
        etaSeconds,
        currentStage,
      }

      this.notifyProgress(job.id, progressUpdate)

      if (currentBytes >= totalBytes) {
        this.clearSimulation(job.id)
        this.notifyStatus(job.id, 'completed')
      }
    }, 250)

    this.activeSimulations.set(job.id, {
      job,
      currentBytes,
      totalBytes,
      intervalId,
    })
  }

  public async pause(jobId: string): Promise<void> {
    const sim = this.activeSimulations.get(jobId)
    if (sim) {
      clearInterval(sim.intervalId)
      this.activeSimulations.delete(jobId)
    }

    this.notifyStatus(jobId, 'paused')
  }

  public async resume(jobId: string): Promise<void> {
    const sim = this.activeSimulations.get(jobId)
    if (sim) {
      return // already running
    }
    // Resume will be triggered with the job object via start
  }

  public async cancel(jobId: string): Promise<void> {
    this.clearSimulation(jobId)
    this.notifyStatus(jobId, 'canceled')
  }

  public async retry(job: DownloadJob): Promise<void> {
    this.clearSimulation(job.id)
    const resetProgress: DownloadProgress = {
      percent: 0,
      downloadedBytes: 0,
      totalBytes: job.progress.totalBytes,
      speedBytesPerSec: 0,
      etaSeconds: null,
      currentStage: 'Preparing to restart download',
    }
    this.notifyProgress(job.id, resetProgress)
    await this.start({
      ...job,
      progress: resetProgress,
      status: 'queued',
      error: null,
    })
  }

  public onProgress(listener: ProgressListener): () => void {
    this.progressListeners.add(listener)
    return () => {
      this.progressListeners.delete(listener)
    }
  }

  public onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener)
    return () => {
      this.statusListeners.delete(listener)
    }
  }

  public dispose(): void {
    for (const [id] of this.activeSimulations) {
      this.clearSimulation(id)
    }
    this.progressListeners.clear()
    this.statusListeners.clear()
  }

  private clearSimulation(jobId: string): void {
    const sim = this.activeSimulations.get(jobId)
    if (sim) {
      clearInterval(sim.intervalId)
      this.activeSimulations.delete(jobId)
    }
  }

  private notifyProgress(jobId: string, progress: DownloadProgress): void {
    for (const listener of this.progressListeners) {
      try {
        listener(jobId, progress)
      } catch (err) {
        console.error('Error in progress listener:', err)
      }
    }
  }

  private notifyStatus(jobId: string, status: DownloadStatus, error?: StructuredError | null): void {
    for (const listener of this.statusListeners) {
      try {
        listener(jobId, status, error)
      } catch (err) {
        console.error('Error in status listener:', err)
      }
    }
  }
}
