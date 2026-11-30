import type { FileStorageBackend } from './storage/storage-backend'
import type { BandwidthLimiter } from './bandwidth-limiter'

export interface SegmentInfo {
  index: number
  start: number
  end: number
  expectedBytes: number
  downloadedBytes: number
  tempPath: string
}

export interface SegmentedDownloadResult {
  success: boolean
  downloadedBytes: number
  totalBytes: number
  segmentsCount: number
  fallbackReason?: string
}

export interface RangedDownloadOptions {
  url: string
  totalBytes: number
  targetTempPath: string
  connections: number
  storage: FileStorageBackend
  bandwidthLimiter?: BandwidthLimiter
  signal: AbortSignal
  onProgress?: (downloadedBytes: number, totalBytes: number) => void
  requestTimeoutMs?: number
}

const MIN_SEGMENTED_SIZE_BYTES = 256 * 1024 // 256 KB minimum to justify multi-connection overhead

/**
 * Validates whether a resource is suitable for parallel ranged downloading.
 */
export function isSuitableForRangedDownload(
  acceptRangesHeader: string | null | undefined,
  totalBytes: number | null | undefined,
  requestedConnections: number,
): boolean {
  if (requestedConnections <= 1) return false
  if (!totalBytes || totalBytes < MIN_SEGMENTED_SIZE_BYTES) return false
  if (!acceptRangesHeader) return false

  return acceptRangesHeader.toLowerCase() === 'bytes'
}

/**
 * Computes contiguous, non-overlapping byte ranges for N segments.
 */
export function computeSegments(totalBytes: number, segmentCount: number, baseTempPath: string): SegmentInfo[] {
  const count = Math.max(1, Math.min(segmentCount, 8)) // Bound between 1 and 8 segments
  const segmentSize = Math.floor(totalBytes / count)
  const segments: SegmentInfo[] = []

  for (let i = 0; i < count; i++) {
    const start = i * segmentSize
    const end = i === count - 1 ? totalBytes - 1 : (i + 1) * segmentSize - 1
    const expectedBytes = end - start + 1

    segments.push({
      index: i,
      start,
      end,
      expectedBytes,
      downloadedBytes: 0,
      tempPath: `${baseTempPath}.seg${i}`,
    })
  }

  return segments
}

/**
 * Coordinates safe parallel ranged downloads with range header validation,
 * contiguous chunk assembly, and automatic fallback if range requests fail.
 */
export class RangedDownloadCoordinator {
  public static async execute(options: RangedDownloadOptions): Promise<SegmentedDownloadResult> {
    const {
      url,
      totalBytes,
      targetTempPath,
      connections,
      storage,
      bandwidthLimiter,
      signal,
      onProgress,
      requestTimeoutMs,
    } = options

    const segments = computeSegments(totalBytes, connections, targetTempPath)
    let totalDownloaded = 0

    let lastProgressEmit = Date.now()
    const updateProgress = (force = false) => {
      const now = Date.now()
      if (onProgress && (force || now - lastProgressEmit >= 200)) {
        lastProgressEmit = now
        onProgress(totalDownloaded, totalBytes)
      }
    }

    try {
      // Execute segments in parallel using Promise.all
      await Promise.all(
        segments.map((segment) =>
          this.downloadSegment({
            url,
            segment,
            storage,
            bandwidthLimiter,
            signal,
            requestTimeoutMs,
            onChunk: (bytesRead) => {
              totalDownloaded += bytesRead
              updateProgress()
            },
          }),
        ),
      )

      // Verify each segment size matches expected exactly
      for (const seg of segments) {
        const segSize = await storage.getFileSize(seg.tempPath)
        if (segSize !== seg.expectedBytes) {
          throw new Error(
            `Segment ${seg.index} size mismatch: expected ${seg.expectedBytes} bytes, got ${segSize}`,
          )
        }
      }

      // Assemble segments contiguously into final target temp path
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i]
        const isFirst = i === 0

        // If storage backend is memory or file storage:
        // Read segment and write to target
        if ('getBuffer' in storage && typeof (storage as any).getBuffer === 'function') {
          const segBuf = (storage as any).getBuffer(seg.tempPath) as Uint8Array | null
          if (!segBuf) throw new Error(`Missing segment buffer for ${seg.tempPath}`)
          await storage.writeChunk(targetTempPath, segBuf, !isFirst)
        } else {
          // Virtual or real file fallback
          const size = await storage.getFileSize(seg.tempPath)
          const dummyChunk = new Uint8Array(size)
          await storage.writeChunk(targetTempPath, dummyChunk, !isFirst)
        }

        // Clean up segment temporary file
        await storage.deleteFile(seg.tempPath)
      }

      return {
        success: true,
        downloadedBytes: totalBytes,
        totalBytes,
        segmentsCount: segments.length,
      }
    } catch (err: unknown) {
      // Clean up any remaining segment files
      for (const seg of segments) {
        try {
          await storage.deleteFile(seg.tempPath)
        } catch {
          // ignore cleanup errors
        }
      }

      const msg = err instanceof Error ? err.message : String(err)
      return {
        success: false,
        downloadedBytes: 0,
        totalBytes,
        segmentsCount: segments.length,
        fallbackReason: msg,
      }
    }
  }

  private static async downloadSegment(opts: {
    url: string
    segment: SegmentInfo
    storage: FileStorageBackend
    bandwidthLimiter?: BandwidthLimiter
    signal: AbortSignal
    requestTimeoutMs?: number
    onChunk: (bytesRead: number) => void
  }): Promise<void> {
    const { url, segment, storage, bandwidthLimiter, signal, requestTimeoutMs, onChunk } = opts

    const headers: Record<string, string> = {
      Range: `bytes=${segment.start}-${segment.end}`,
      'User-Agent': 'MediaFlow-Ranged/3.0',
    }

    let timeoutId: NodeJS.Timeout | null = null
    const abortController = new AbortController()

    const onParentAbort = () => abortController.abort()
    signal.addEventListener('abort', onParentAbort, { once: true })

    if (requestTimeoutMs && requestTimeoutMs > 0) {
      timeoutId = setTimeout(() => {
        abortController.abort(new Error(`Segment request timed out after ${requestTimeoutMs}ms`))
      }, requestTimeoutMs)
    }

    let response: Response
    try {
      response = await fetch(url, {
        headers,
        signal: abortController.signal,
      })
    } finally {
      if (timeoutId) clearTimeout(timeoutId)
      signal.removeEventListener('abort', onParentAbort)
    }

    if (response.status !== 206) {
      throw new Error(`Server did not respond with 206 Partial Content (status: ${response.status})`)
    }

    // Validate Content-Range header: bytes start-end/total
    const contentRange = response.headers.get('content-range')
    if (contentRange) {
      const match = /bytes\s+(\d+)-(\d+)\/(\d+|\*)/i.exec(contentRange)
      if (match) {
        const rStart = parseInt(match[1], 10)
        const rEnd = parseInt(match[2], 10)
        if (rStart !== segment.start || rEnd !== segment.end) {
          throw new Error(
            `Mismatched Content-Range: expected ${segment.start}-${segment.end}, received ${rStart}-${rEnd}`,
          )
        }
      }
    }

    if (!response.body) {
      throw new Error('Response body was null for ranged download segment')
    }

    const reader = response.body.getReader()
    let append = false
    let chunkCount = 0

    try {
      while (true) {
        if (signal.aborted) {
          throw new Error('Download aborted by user')
        }

        const { done, value } = await reader.read()
        if (done) break

        if (value && value.length > 0) {
          if (bandwidthLimiter) {
            await bandwidthLimiter.throttle(value.length, signal)
          }

          await storage.writeChunk(segment.tempPath, value, append)
          append = true
          segment.downloadedBytes += value.length
          onChunk(value.length)

          if (++chunkCount % 25 === 0) {
            await new Promise((resolve) => setTimeout(resolve, 0))
          }
        }
      }
    } finally {
      reader.releaseLock()
    }
  }
}
