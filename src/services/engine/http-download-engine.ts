import type { DownloadEngine, ProgressListener, StatusListener } from '../contracts/download-engine'
import type { DownloadJob, DownloadProgress } from '@/domain/models/download-job'
import type { StructuredError } from '@/domain/models/errors'
import { DownloadDomainError } from '@/domain/models/errors'
import type { ProviderRegistry } from '../adapters/provider-registry'
import type { FileStorageBackend } from './storage/storage-backend'
import { MemoryStorageBackend } from './storage/memory-storage'
import { buildSafeFilename } from './storage/collision-resolver'
import { validateTransition } from './state-machine'
import { DownloadEventBridge } from './event-bridge'
import { BandwidthLimiter } from './bandwidth-limiter'
import { RangedDownloadCoordinator, isSuitableForRangedDownload } from './ranged-download-coordinator'
import { assertSufficientDiskSpace } from './queue-reconciler'
import { redactSensitiveData, redactSensitiveString } from './redacting-logger'
import { checkServerYtdlAvailable } from './storage/disk-storage'
import type { FileSystemService } from '../contracts/filesystem-service'

interface ActiveTransfer {
  job: DownloadJob
  abortController: AbortController
  tempPath: string
  finalPath: string
  canResume: boolean
  downloadedBytes: number
  totalBytes: number | null
  speedSamples: Array<{ timestamp: number; bytes: number }>
}

export interface HttpDownloadEngineOptions {
  requestTimeoutMs?: number
  bandwidthCapKbps?: number
  fsService?: FileSystemService
  maxRetries?: number
}

export class HttpDownloadEngine implements DownloadEngine {
  public readonly isMock = false
  public readonly eventBridge: DownloadEventBridge
  public readonly storage: FileStorageBackend
  public readonly bandwidthLimiter: BandwidthLimiter
  private providerRegistry?: ProviderRegistry
  private fsService?: FileSystemService

  private activeTransfers = new Map<string, ActiveTransfer>()
  private abortedJobIds = new Set<string>()
  private legacyProgressListeners = new Set<ProgressListener>()
  private legacyStatusListeners = new Set<StatusListener>()

  private options?: HttpDownloadEngineOptions
  private readonly maxRetries: number

  constructor(
    storageBackend?: FileStorageBackend,
    eventBridge?: DownloadEventBridge,
    providerRegistry?: ProviderRegistry,
    options?: HttpDownloadEngineOptions,
  ) {
    this.storage = storageBackend || new MemoryStorageBackend()
    this.eventBridge = eventBridge || new DownloadEventBridge()
    this.providerRegistry = providerRegistry
    this.options = options
    this.fsService = options?.fsService
    this.maxRetries = options?.maxRetries ?? 3
    this.bandwidthLimiter = new BandwidthLimiter(options?.bandwidthCapKbps ?? 0)

    // Connect legacy listeners to event bridge
    this.eventBridge.onJobProgress((e) => {
      for (const listener of this.legacyProgressListeners) {
        try {
          listener(e.jobId, e.progress)
        } catch (err) {
          console.error('Error in progress listener:', err)
        }
      }
    })

    this.eventBridge.onJobStatusChange((e) => {
      for (const listener of this.legacyStatusListeners) {
        try {
          listener(e.jobId, e.status, e.error)
        } catch (err) {
          console.error('Error in status listener:', err)
        }
      }
    })
  }

  public setProviderRegistry(registry: ProviderRegistry): void {
    this.providerRegistry = registry
  }

  public setFileSystemService(fsService: FileSystemService): void {
    this.fsService = fsService
  }

  public setBandwidthCapKbps(capKbps: number): void {
    this.bandwidthLimiter.setCapKbps(capKbps)
  }

  public async start(job: DownloadJob): Promise<void> {
    if (this.activeTransfers.has(job.id)) {
      return // Already in progress
    }

    // 0. Redacted logging of start action
    this.eventBridge.log(
      'info',
      'HttpDownloadEngine',
      redactSensitiveString(`Initiating download for job ${job.id}`),
      redactSensitiveData({
        url: job.url,
        format: job.options.format,
        quality: job.options.quality,
      }),
    )

    // 1. Terminal failure state check: maximum retries
    if ((job.retryCount || 0) >= this.maxRetries) {
      const terminalError: StructuredError = {
        code: 'ERR_MAX_RETRIES_EXCEEDED',
        category: 'process',
        message: `Download has failed ${this.maxRetries} times and reached the maximum retry limit.`,
        retryable: false,
        timestamp: new Date().toISOString(),
      }
      this.eventBridge.emitJobStatusChange(job.id, 'failed', terminalError)
      return
    }

    // 2. Verify provider permissions if registry is available
    if (this.providerRegistry) {
      const adapter = this.providerRegistry.findAdapterForUrl(job.url)
      if (adapter?.validateDownloadPermission) {
        const perm = adapter.validateDownloadPermission(job)
        if (!perm.permitted) {
          const structuredErr: StructuredError = {
            code: perm.code || 'ERR_RESTRICTED_PLATFORM',
            category: 'unsupported_source',
            message: perm.reason || 'Download not authorized for this media source',
            retryable: false,
            timestamp: new Date().toISOString(),
          }

          this.eventBridge.log(
            'warn',
            'HttpDownloadEngine',
            `Download rejected due to platform restrictions: ${job.id}`,
            { reason: perm.reason },
          )

          try {
            validateTransition(job.id, job.status, 'failed')
          } catch {
            // ignore
          }

          this.eventBridge.emitJobStatusChange(job.id, 'failed', structuredErr)
          return
        }
      }
    }

    // 3. State transition validation
    try {
      validateTransition(job.id, job.status, 'downloading')
    } catch (err) {
      if (err instanceof DownloadDomainError) {
        this.eventBridge.emitJobStatusChange(job.id, 'failed', err.structuredError)
        return
      }
    }

    // 4. Pre-flight storage space check
    const folder = job.options.outputFolder || 'Downloads/Media'
    if (this.fsService && job.progress.totalBytes) {
      try {
        await assertSufficientDiskSpace(job.progress.totalBytes, this.fsService, folder)
      } catch (err: unknown) {
        if (err instanceof DownloadDomainError) {
          this.eventBridge.emitJobStatusChange(job.id, 'failed', err.structuredError)
          return
        }
      }
    }

    // 5. Prepare paths and safe filenames
    const safeFilename = buildSafeFilename(
      job.metadata.title,
      job.metadata.id,
      job.options.quality,
      job.options.format,
      job.options.filenameTemplate,
    )

    const rawTargetPath = `${folder.replace(/\\/g, '/').replace(/\/$/, '')}/${safeFilename}`
    const collision = await this.storage.resolveCollision(
      rawTargetPath,
      job.options.collisionBehavior,
    )

    if (collision.shouldSkip) {
      this.eventBridge.log(
        'info',
        'HttpDownloadEngine',
        `File exists, skipped per collision policy: ${rawTargetPath}`,
      )
      this.eventBridge.emitJobStatusChange(job.id, 'completed', null, rawTargetPath)
      return
    }

    const finalPath = collision.finalPath
    const tempPath = `${finalPath}.part`
    const abortController = new AbortController()

    // 6. Check for existing partial file if resuming
    let initialBytes = 0
    const canResume = job.canResume ?? false

    try {
      if (await this.storage.fileExists(tempPath)) {
        initialBytes = await this.storage.getFileSize(tempPath)
      }
    } catch {
      initialBytes = 0
    }

    const transfer: ActiveTransfer = {
      job,
      abortController,
      tempPath,
      finalPath,
      canResume,
      downloadedBytes: initialBytes,
      totalBytes: job.progress.totalBytes,
      speedSamples: [{ timestamp: Date.now(), bytes: initialBytes }],
    }

    this.activeTransfers.set(job.id, transfer)
    this.eventBridge.emitJobStatusChange(job.id, 'downloading', null, null)

    // 7. Check if eligible for backend yt-dlp execution
    const isYouTube =
      job.metadata?.provider === 'youtube' ||
      job.url.includes('youtube.com') ||
      job.url.includes('youtu.be')

    if (isYouTube) {
      const ytdlAvailable = await checkServerYtdlAvailable().catch(() => false)
      if (ytdlAvailable) {
        this.executeYtDlpStream(transfer).catch((err) => {
          this.handleTransferError(job.id, err)
        })
        return
      }
    }

    // 8. Check if eligible for parallel ranged download
    const connections = job.options.perJobConnections ?? 1
    const isBrandNewTransfer = initialBytes === 0

    if (
      isBrandNewTransfer &&
      connections > 1 &&
      job.progress.totalBytes &&
      job.progress.totalBytes >= 256 * 1024
    ) {
      this.probeAndExecuteSegmented(transfer, connections).catch((err) => {
        this.handleTransferError(job.id, err)
      })
      return
    }

    // 9. Execute single-stream download asynchronously
    this.executeStream(transfer).catch((err) => {
      this.handleTransferError(job.id, err)
    })
  }

  private resolveEffectiveDownloadUrl(job: DownloadJob): string {
    return job.url
  }

  private async executeYtDlpStream(transfer: ActiveTransfer): Promise<void> {
    const { job, abortController, finalPath } = transfer
    const safeFilename = buildSafeFilename(
      job.metadata.title,
      job.metadata.id,
      job.options.quality,
      job.options.format,
      job.options.filenameTemplate,
    )

    try {
      const resp = await fetch('/api/ytdl/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: job.id,
          url: job.url,
          outputFolder: job.options.outputFolder || 'Downloads/Media',
          filename: safeFilename,
          quality: job.options.quality,
          format: job.options.format,
          audioOnly: Boolean(job.options.audioOnly || job.options.mediaType === 'audio'),
          bandwidthCapKbps: this.options?.bandwidthCapKbps || 0,
        }),
        signal: abortController.signal,
      })

      if (!resp.ok) {
        throw new DownloadDomainError(
          `YouTube download service failed with HTTP ${resp.status}`,
          'network',
          'ERR_YTDL_SERVICE_FAILED',
        )
      }

      if (!resp.body) {
        throw new DownloadDomainError('No response stream received from backend', 'network')
      }

      const reader = resp.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n\n')
        buffer = lines.pop() || ''

        for (const block of lines) {
          const trimmed = block.trim()
          if (!trimmed.startsWith('data:')) continue
          const jsonStr = trimmed.slice(5).trim()
          try {
            const event = JSON.parse(jsonStr)
            if (event.type === 'progress') {
              transfer.downloadedBytes = event.downloadedBytes ?? transfer.downloadedBytes
              transfer.totalBytes = event.totalBytes ?? transfer.totalBytes

              const progress: DownloadProgress = {
                percent: Math.min(100, Math.max(0, event.percent ?? 0)),
                downloadedBytes: event.downloadedBytes ?? 0,
                totalBytes: event.totalBytes ?? null,
                speedBytesPerSec: event.speedBytesPerSec ?? 0,
                etaSeconds: event.etaSeconds ?? null,
                currentStage: event.currentStage || 'Downloading media',
              }
              this.eventBridge.emitJobProgress(job.id, progress)
            } else if (event.type === 'completed') {
              this.activeTransfers.delete(job.id)
              const completedPath = event.finalPath || finalPath

              const completeProgress: DownloadProgress = {
                percent: 100,
                downloadedBytes: transfer.totalBytes || transfer.downloadedBytes || 1,
                totalBytes: transfer.totalBytes || transfer.downloadedBytes || 1,
                speedBytesPerSec: 0,
                etaSeconds: 0,
                currentStage: 'Completed & finalized',
              }
              this.eventBridge.emitJobProgress(job.id, completeProgress)
              this.eventBridge.emitJobStatusChange(job.id, 'completed', null, completedPath)
              return
            } else if (event.type === 'failed') {
              throw new DownloadDomainError(
                event.error || 'Download failed in yt-dlp backend',
                'process',
                'ERR_YTDL_EXECUTION_FAILED',
              )
            }
          } catch (pErr) {
            if (pErr instanceof DownloadDomainError) throw pErr
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return // Paused or canceled
      }
      throw err
    }
  }

  private async probeAndExecuteSegmented(
    transfer: ActiveTransfer,
    connections: number,
  ): Promise<void> {
    const { job, abortController, tempPath, finalPath } = transfer
    const targetUrl = this.resolveEffectiveDownloadUrl(job)
    let supportsRanges = false

    try {
      const probeRes = await fetch(targetUrl, {
        method: 'HEAD',
        signal: AbortSignal.any
          ? AbortSignal.any([
              abortController.signal,
              AbortSignal.timeout(this.options?.requestTimeoutMs || 3000),
            ])
          : abortController.signal,
      })
      const acceptRanges = probeRes.headers.get('accept-ranges')
      supportsRanges = isSuitableForRangedDownload(
        acceptRanges,
        job.progress.totalBytes,
        connections,
      )
    } catch {
      supportsRanges = false
    }

    if (!supportsRanges) {
      return this.executeStream(transfer)
    }

    this.eventBridge.log(
      'info',
      'HttpDownloadEngine',
      `Starting parallel ranged download with ${connections} segments for job ${job.id}`,
    )

    const segmentedResult = await RangedDownloadCoordinator.execute({
      url: targetUrl,
      totalBytes: job.progress.totalBytes!,
      targetTempPath: tempPath,
      connections,
      storage: this.storage,
      bandwidthLimiter: this.bandwidthLimiter,
      signal: abortController.signal,
      requestTimeoutMs: this.options?.requestTimeoutMs,
      onProgress: (bytesDownloaded, total) => {
        transfer.downloadedBytes = bytesDownloaded
        transfer.totalBytes = total
        this.emitProgressUpdate(transfer)
      },
    })

    if (segmentedResult.success) {
      await this.storage.renameFile(tempPath, finalPath)
      this.activeTransfers.delete(job.id)

      const completeProgress: DownloadProgress = {
        percent: 100,
        downloadedBytes: segmentedResult.downloadedBytes,
        totalBytes: segmentedResult.totalBytes,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        currentStage: 'Completed & finalized (Parallel Ranged)',
      }

      this.eventBridge.emitJobProgress(job.id, completeProgress)
      this.eventBridge.emitJobStatusChange(job.id, 'completed', null, finalPath)
      return
    }

    // Parallel ranged failed or unsupported; log and fallback smoothly to single-stream
    this.eventBridge.log(
      'info',
      'HttpDownloadEngine',
      `Parallel segmented download fell back to single stream: ${segmentedResult.fallbackReason}`,
    )
    return this.executeStream(transfer)
  }

  private async executeStream(transfer: ActiveTransfer): Promise<void> {
    const { job, abortController, tempPath, finalPath } = transfer
    const targetUrl = this.resolveEffectiveDownloadUrl(job)
    const requestHeaders: Record<string, string> = {
      'User-Agent': 'MediaFlow-Engine/3.0',
    }

    const isResumeAttempt = transfer.downloadedBytes > 0 && transfer.canResume
    if (isResumeAttempt) {
      requestHeaders['Range'] = `bytes=${transfer.downloadedBytes}-`
      this.eventBridge.log(
        'info',
        'HttpDownloadEngine',
        `Resuming download from byte ${transfer.downloadedBytes} for job ${job.id}`,
      )
    }

    let response: Response
    let timeoutId: NodeJS.Timeout | null = null
    const timeoutMs = this.options?.requestTimeoutMs

    if (timeoutMs && timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        abortController.abort(new Error(`Request timed out after ${timeoutMs}ms`))
      }, timeoutMs)
    }

    try {
      response = await fetch(targetUrl, {
        method: 'GET',
        headers: requestHeaders,
        signal: abortController.signal,
      })
    } catch (err: unknown) {
      if (timeoutId) clearTimeout(timeoutId)
      if (this.abortedJobIds.has(job.id)) {
        return // Aborted intentionally by pause/cancel
      }
      const isTimeout =
        (err instanceof Error && /timed out/i.test(err.message)) ||
        (abortController.signal.reason && /timed out/i.test(String(abortController.signal.reason)))

      throw new DownloadDomainError(
        isTimeout
          ? `Network request timed out: ${err instanceof Error ? err.message : String(err)}`
          : `Network request failed: ${err instanceof Error ? err.message : String(err)}`,
        'network',
        isTimeout ? 'ERR_TIMEOUT' : 'ERR_NETWORK_FAILURE',
        true,
      )
    } finally {
      if (timeoutId) clearTimeout(timeoutId)
    }

    if (!response.ok) {
      // If 416 Range Not Satisfiable on resume attempt, reset and restart from 0
      if (response.status === 416 && isResumeAttempt) {
        this.eventBridge.log(
          'warn',
          'HttpDownloadEngine',
          `Range not satisfiable (416). Resetting partial file for job ${job.id}`,
        )
        await this.storage.deleteFile(tempPath)
        transfer.downloadedBytes = 0
        transfer.canResume = false
        return this.executeStream(transfer)
      }

      throw new DownloadDomainError(
        `HTTP transfer failed with status ${response.status} (${response.statusText})`,
        'network',
        'ERR_SERVER_ERROR',
        response.status >= 500,
      )
    }

    // Determine transport capabilities
    const acceptRanges = response.headers.get('accept-ranges')?.toLowerCase() === 'bytes'
    const isPartialContent = response.status === 206
    transfer.canResume = acceptRanges || isPartialContent
    job.canResume = transfer.canResume

    // Parse total bytes
    let totalBytes: number | null = null
    const contentRange = response.headers.get('content-range')
    if (contentRange) {
      const match = /\/(\d+)$/.exec(contentRange)
      if (match && match[1]) {
        totalBytes = parseInt(match[1], 10)
      }
    } else {
      const lenHeader = response.headers.get('content-length')
      if (lenHeader) {
        const parsedLen = parseInt(lenHeader, 10)
        totalBytes = isPartialContent ? transfer.downloadedBytes + parsedLen : parsedLen
      }
    }

    if (totalBytes !== null && !isNaN(totalBytes)) {
      transfer.totalBytes = totalBytes
    }

    if (!response.body) {
      throw new DownloadDomainError('Response body is empty', 'process', 'ERR_EMPTY_RESPONSE', false)
    }

    // If server returned 200 OK despite resume header, it doesn't support Range; reset from 0
    let append = isResumeAttempt && isPartialContent
    if (isResumeAttempt && response.status === 200) {
      this.eventBridge.log(
        'info',
        'HttpDownloadEngine',
        `Server ignored Range header (sent 200 OK). Overwriting partial file from byte 0.`,
      )
      transfer.downloadedBytes = 0
      append = false
    }

    const reader = response.body.getReader()
    let lastProgressEmit = Date.now()
    let chunkCount = 0

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        if (value && value.length > 0) {
          // Bandwidth cap throttling with backpressure
          if (this.bandwidthLimiter.getCapKbps() > 0) {
            await this.bandwidthLimiter.throttle(value.length, abortController.signal)
          }

          await this.storage.writeChunk(tempPath, value, append)
          append = true
          transfer.downloadedBytes += value.length

          const now = Date.now()
          // Sample speed measurements (rolling window of 1.5 seconds)
          transfer.speedSamples.push({ timestamp: now, bytes: transfer.downloadedBytes })
          const windowCutoff = now - 1500
          transfer.speedSamples = transfer.speedSamples.filter((s) => s.timestamp >= windowCutoff)

          // Throttle UI progress events to at most once every 200ms
          if (now - lastProgressEmit >= 200) {
            lastProgressEmit = now
            this.emitProgressUpdate(transfer)
          }

          // Periodic event-loop yield every 25 chunks to guarantee UI thread responsiveness
          if (++chunkCount % 25 === 0) {
            await new Promise((resolve) => setTimeout(resolve, 0))
          }
        }
      }
    } finally {
      reader.releaseLock()
    }

    // Transfer completed
    this.activeTransfers.delete(job.id)

    // Atomically finalize file (.part -> final destination)
    await this.storage.renameFile(tempPath, finalPath)

    const finalDownloaded = transfer.downloadedBytes
    const finalTotal = transfer.totalBytes || finalDownloaded

    const completeProgress: DownloadProgress = {
      percent: 100,
      downloadedBytes: finalDownloaded,
      totalBytes: finalTotal,
      speedBytesPerSec: 0,
      etaSeconds: 0,
      currentStage: 'Completed & finalized',
    }

    this.eventBridge.emitJobProgress(job.id, completeProgress)
    this.eventBridge.emitJobStatusChange(job.id, 'completed', null, finalPath)

    this.eventBridge.log('info', 'HttpDownloadEngine', `Download finalized successfully: ${finalPath}`, {
      jobId: job.id,
      bytes: finalDownloaded,
    })
  }

  private emitProgressUpdate(transfer: ActiveTransfer): void {
    const { job, downloadedBytes, totalBytes, speedSamples } = transfer
    let speedBytesPerSec = 0

    if (speedSamples.length >= 2) {
      const earliest = speedSamples[0]
      const latest = speedSamples[speedSamples.length - 1]
      const deltaSec = (latest.timestamp - earliest.timestamp) / 1000
      if (deltaSec > 0.05) {
        speedBytesPerSec = Math.round((latest.bytes - earliest.bytes) / deltaSec)
      }
    }

    const percent =
      totalBytes && totalBytes > 0
        ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
        : 0

    const remainingBytes = totalBytes ? Math.max(0, totalBytes - downloadedBytes) : null
    const etaSeconds =
      remainingBytes !== null && speedBytesPerSec > 0
        ? Math.ceil(remainingBytes / speedBytesPerSec)
        : null

    let stage = 'Downloading media'
    if (percent > 0 && percent < 99) {
      stage = `Transferring stream (${percent}%)`
    } else if (percent >= 99) {
      stage = 'Verifying and writing final stream'
    }

    const progress: DownloadProgress = {
      percent,
      downloadedBytes,
      totalBytes,
      speedBytesPerSec,
      etaSeconds,
      currentStage: stage,
    }

    this.eventBridge.emitJobProgress(job.id, progress)
  }

  public async pause(jobId: string): Promise<void> {
    this.abortedJobIds.add(jobId)
    const transfer = this.activeTransfers.get(jobId)
    if (!transfer) {
      return
    }

    transfer.abortController.abort()
    if (typeof window !== 'undefined') {
      fetch('/api/ytdl/abort', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId }),
      }).catch(() => {})
    }
    this.activeTransfers.delete(jobId)

    this.eventBridge.log('info', 'HttpDownloadEngine', `Download paused: ${jobId}`, {
      canResume: transfer.canResume,
      downloadedBytes: transfer.downloadedBytes,
    })

    const pausedProgress: DownloadProgress = {
      percent: transfer.totalBytes
        ? Math.round((transfer.downloadedBytes / transfer.totalBytes) * 100)
        : 0,
      downloadedBytes: transfer.downloadedBytes,
      totalBytes: transfer.totalBytes,
      speedBytesPerSec: 0,
      etaSeconds: null,
      currentStage: transfer.canResume ? 'Paused (Resumable)' : 'Paused (Restart required)',
    }

    this.eventBridge.emitJobProgress(jobId, pausedProgress)
    this.eventBridge.emitJobStatusChange(jobId, 'paused')
  }

  public async resume(jobId: string): Promise<void> {
    const transfer = this.activeTransfers.get(jobId)
    if (transfer) return // Already running
    // Resume is triggered via start(job)
  }

  public async cancel(jobId: string): Promise<void> {
    this.abortedJobIds.add(jobId)
    const transfer = this.activeTransfers.get(jobId)
    if (transfer) {
      transfer.abortController.abort()
      if (typeof window !== 'undefined') {
        fetch('/api/ytdl/abort', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jobId }),
        }).catch(() => {})
      }
      this.activeTransfers.delete(jobId)

      // Clean up partial file on cancel
      try {
        await this.storage.deleteFile(transfer.tempPath)
        this.eventBridge.log('info', 'HttpDownloadEngine', `Cleaned up partial file: ${transfer.tempPath}`)
      } catch (err) {
        console.warn(`Failed to cleanup temp file ${transfer.tempPath}:`, err)
      }
    }

    this.eventBridge.emitJobStatusChange(jobId, 'canceled')
  }

  public async retry(job: DownloadJob): Promise<void> {
    await this.cancel(job.id)
    this.abortedJobIds.delete(job.id)

    const nextRetryCount = (job.retryCount || 0) + 1

    const resetProgress: DownloadProgress = {
      percent: 0,
      downloadedBytes: 0,
      totalBytes: job.progress.totalBytes,
      speedBytesPerSec: 0,
      etaSeconds: null,
      currentStage: 'Preparing to restart transfer',
    }

    this.eventBridge.emitJobProgress(job.id, resetProgress)
    await this.start({
      ...job,
      retryCount: nextRetryCount,
      status: 'queued',
      progress: resetProgress,
      error: null,
    })
  }

  private handleTransferError(jobId: string, error: unknown): void {
    const isAborted = this.abortedJobIds.has(jobId)
    this.abortedJobIds.delete(jobId)

    if (isAborted) {
      return // Intentionally aborted by pause or cancel
    }

    this.activeTransfers.delete(jobId)

    const structured: StructuredError =
      error instanceof DownloadDomainError
        ? error.structuredError
        : {
            code: 'ERR_DOWNLOAD_FAILED',
            category: 'process',
            message: error instanceof Error ? error.message : String(error),
            retryable: true,
            timestamp: new Date().toISOString(),
          }

    this.eventBridge.log('error', 'HttpDownloadEngine', `Download failed for job ${jobId}`, {
      error: structured,
    })

    this.eventBridge.emitJobStatusChange(jobId, 'failed', structured)
  }

  public onProgress(listener: ProgressListener): () => void {
    this.legacyProgressListeners.add(listener)
    return () => {
      this.legacyProgressListeners.delete(listener)
    }
  }

  public onStatusChange(listener: StatusListener): () => void {
    this.legacyStatusListeners.add(listener)
    return () => {
      this.legacyStatusListeners.delete(listener)
    }
  }

  public dispose(): void {
    for (const [id, transfer] of this.activeTransfers) {
      transfer.abortController.abort()
      this.activeTransfers.delete(id)
    }
    this.legacyProgressListeners.clear()
    this.legacyStatusListeners.clear()
  }

  public shutdown(): void {
    this.dispose()
  }
}
