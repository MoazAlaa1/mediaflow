import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { HttpDownloadEngine } from '@/services/engine/http-download-engine'
import { MemoryStorageBackend } from '@/services/engine/storage/memory-storage'
import { DownloadEventBridge } from '@/services/engine/event-bridge'
import { ProviderRegistry } from '@/services/adapters/provider-registry'
import { HttpMediaSourceAdapter } from '@/services/adapters/http-media-adapter'
import { YouTubeSourceAdapter } from '@/services/adapters/youtube-adapter'
import type { DownloadJob, DownloadProgress, DownloadStatus } from '@/domain/models/download-job'
import { DEFAULT_DOWNLOAD_OPTIONS } from '@/domain/models/download-options'

describe('HttpDownloadEngine (Integration with Local HTTP Server)', () => {
  let server: http.Server
  let serverPort: number
  let serverBaseUrl: string
  let flakyCount = 0

  // Deterministic 8KB binary test payload
  const testPayload = Buffer.alloc(8192)
  for (let i = 0; i < testPayload.length; i++) {
    testPayload[i] = i % 256
  }

  beforeEach(async () => {
    flakyCount = 0
    server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', `http://localhost:${serverPort}`)

      if (url.pathname === '/media/full.mp4') {
        const rangeHeader = req.headers.range

        if (rangeHeader) {
          // Range request: bytes=start-end
          const match = /bytes=(\d+)-(\d+)?/.exec(rangeHeader)
          if (match) {
            const start = parseInt(match[1], 10)
            const end = match[2] ? parseInt(match[2], 10) : testPayload.length - 1
            const chunk = testPayload.subarray(start, end + 1)

            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${testPayload.length}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunk.length,
              'Content-Type': 'video/mp4',
            })
            res.end(chunk)
            return
          }
        }

        res.writeHead(200, {
          'Content-Length': testPayload.length,
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
        })
        res.end(testPayload)
        return
      }

      if (url.pathname === '/media/no-range.mp4') {
        // Does not support Range
        res.writeHead(200, {
          'Content-Length': testPayload.length,
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'none',
        })
        res.end(testPayload)
        return
      }

      if (url.pathname === '/media/slow.mp4') {
        const rangeHeader = req.headers.range
        if (rangeHeader) {
          const match = /bytes=(\d+)-(\d+)?/.exec(rangeHeader)
          if (match) {
            const start = parseInt(match[1], 10)
            const end = testPayload.length - 1
            const chunk = testPayload.subarray(start, end + 1)
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${testPayload.length}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunk.length,
              'Content-Type': 'video/mp4',
            })
            res.end(chunk)
            return
          }
        }

        // Slow streaming for testing pause/cancel
        res.writeHead(200, {
          'Content-Length': testPayload.length,
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
        })
        // Write first chunk immediately, keep stream open
        res.write(testPayload.subarray(0, 1024))
        // Do not end immediately to allow cancel/pause testing
        return
      }

      if (url.pathname === '/error/404') {
        res.writeHead(404)
        res.end('Not Found')
        return
      }

      if (url.pathname === '/error/500') {
        res.writeHead(500)
        res.end('Server Crash')
        return
      }

      if (url.pathname === '/error/flaky.mp4') {
        flakyCount++
        if (flakyCount === 1) {
          res.writeHead(503, { 'Content-Type': 'text/plain' })
          res.end('Service Unavailable')
          return
        }
        res.writeHead(200, {
          'Content-Length': testPayload.length,
          'Content-Type': 'video/mp4',
        })
        res.end(testPayload)
        return
      }

      if (url.pathname === '/media/hanging.mp4') {
        // Do not respond to test client timeout
        return
      }

      res.writeHead(404)
      res.end()
    })

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        serverPort = (server.address() as AddressInfo).port
        serverBaseUrl = `http://127.0.0.1:${serverPort}`
        resolve()
      })
    })
  })

  afterEach(async () => {
    if (typeof server?.closeAllConnections === 'function') {
      server.closeAllConnections()
    }
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  it('downloads real chunked stream, updates progress, and atomically finalizes file', async () => {
    const storage = new MemoryStorageBackend()
    const eventBridge = new DownloadEventBridge()
    const registry = new ProviderRegistry()
    registry.register(new HttpMediaSourceAdapter())

    const engine = new HttpDownloadEngine(storage, eventBridge, registry)

    const job: DownloadJob = {
      id: 'job-real-stream',
      url: `${serverBaseUrl}/media/full.mp4`,
      metadata: {
        id: 'full-1',
        title: 'Full Binary Stream',
        author: 'Local Server',
        durationSeconds: 10,
        thumbnailUrl: '',
        sourceUrl: `${serverBaseUrl}/media/full.mp4`,
        provider: 'generic',
        isPlaylist: false,
        availableFormats: [],
      },
      options: DEFAULT_DOWNLOAD_OPTIONS,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: testPayload.length,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      canResume: true,
      playlistId: null,
      playlistIndex: null,
    }

    const progressReports: DownloadProgress[] = []
    let finalStatus: DownloadStatus | null = null
    let finalPath: string | null = null

    eventBridge.onJobProgress((e) => {
      if (e.jobId === job.id) progressReports.push(e.progress)
    })

    eventBridge.onJobStatusChange((e) => {
      if (e.jobId === job.id) {
        finalStatus = e.status
        if (e.outputPath) finalPath = e.outputPath
      }
    })

    await engine.start(job)

    // Wait briefly for stream to finish
    await new Promise((r) => setTimeout(r, 200))

    expect(finalStatus).toBe('completed')
    expect(finalPath).toBeDefined()
    expect(progressReports.length).toBeGreaterThanOrEqual(1)

    // Verify downloaded byte count matches original payload exactly
    const lastProgress = progressReports[progressReports.length - 1]
    expect(lastProgress.downloadedBytes).toBe(testPayload.length)
    expect(lastProgress.percent).toBe(100)

    // Verify atomic file in memory storage matches binary buffer exactly
    const savedBuffer = storage.getBuffer(finalPath!)
    expect(savedBuffer).toBeDefined()
    expect(savedBuffer?.length).toBe(testPayload.length)
    expect(Buffer.from(savedBuffer!).equals(testPayload)).toBe(true)

    // Verify temporary .part file was removed after atomic finalization
    expect(await storage.fileExists(`${finalPath!}.part`)).toBe(false)
  })

  it('cleans up temporary partial files upon cancellation', async () => {
    const storage = new MemoryStorageBackend()
    const eventBridge = new DownloadEventBridge()
    const engine = new HttpDownloadEngine(storage, eventBridge)

    const job: DownloadJob = {
      id: 'job-cancel-test',
      url: `${serverBaseUrl}/media/slow.mp4`,
      metadata: {
        id: 'slow-1',
        title: 'Slow Stream',
        author: 'Local Server',
        durationSeconds: 100,
        thumbnailUrl: '',
        sourceUrl: `${serverBaseUrl}/media/slow.mp4`,
        provider: 'generic',
        isPlaylist: false,
        availableFormats: [],
      },
      options: DEFAULT_DOWNLOAD_OPTIONS,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: testPayload.length,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      playlistId: null,
      playlistIndex: null,
    }

    let statusResult: DownloadStatus | null = null
    eventBridge.onJobStatusChange((e) => {
      if (e.jobId === job.id) statusResult = e.status
    })

    await engine.start(job)
    await new Promise((r) => setTimeout(r, 50))

    // Cancel while active
    await engine.cancel(job.id)

    expect(statusResult).toBe('canceled')

    // Confirm that any temporary .part files were deleted
    const allFiles = storage.listFiles()
    const partFiles = allFiles.filter((f) => f.endsWith('.part'))
    expect(partFiles.length).toBe(0)
  })

  it('handles server errors with structured diagnostic errors', async () => {
    const storage = new MemoryStorageBackend()
    const eventBridge = new DownloadEventBridge()
    const engine = new HttpDownloadEngine(storage, eventBridge)

    const job: DownloadJob = {
      id: 'job-404-test',
      url: `${serverBaseUrl}/error/404`,
      metadata: {
        id: 'err-1',
        title: 'Missing File',
        author: 'Server',
        durationSeconds: 0,
        thumbnailUrl: '',
        sourceUrl: `${serverBaseUrl}/error/404`,
        provider: 'generic',
        isPlaylist: false,
        availableFormats: [],
      },
      options: DEFAULT_DOWNLOAD_OPTIONS,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 100,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      playlistId: null,
      playlistIndex: null,
    }

    let failedStatus = false
    let errorCode = ''

    eventBridge.onJobStatusChange((e) => {
      if (e.jobId === job.id && e.status === 'failed') {
        failedStatus = true
        errorCode = e.error?.code || ''
      }
    })

    await engine.start(job)
    await new Promise((r) => setTimeout(r, 100))

    expect(failedStatus).toBe(true)
    expect(errorCode).toBe('ERR_SERVER_ERROR')
  })

  it('strictly enforces YouTube policy compliance and rejects arbitrary downloading', async () => {
    const storage = new MemoryStorageBackend()
    const eventBridge = new DownloadEventBridge()
    const registry = new ProviderRegistry()
    registry.register(new YouTubeSourceAdapter())

    const engine = new HttpDownloadEngine(storage, eventBridge, registry)

    const youtubeJob: DownloadJob = {
      id: 'job-yt-compliance',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      metadata: {
        id: 'dQw4w9WgXcQ',
        title: 'Sample Video',
        author: 'Rick Astley',
        durationSeconds: 212,
        thumbnailUrl: '',
        sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        provider: 'youtube',
        isPlaylist: false,
        availableFormats: [],
      },
      options: DEFAULT_DOWNLOAD_OPTIONS,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 50000000,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      playlistId: null,
      playlistIndex: null,
    }

    let failedEvent: any = null
    eventBridge.onJobStatusChange((e) => {
      if (e.jobId === youtubeJob.id && e.status === 'failed') {
        failedEvent = e
      }
    })

    await engine.start(youtubeJob)

    expect(failedEvent).toBeDefined()
    expect(failedEvent.status).toBe('failed')
    expect(failedEvent.error?.code).toBe('RESTRICTED_PLATFORM')
    expect(failedEvent.error?.message).toContain('Terms of Service')
    expect(failedEvent.error?.message).toContain('access controls')
  })

  it('pauses active transfer and resumes from byte offset using HTTP Range headers', async () => {
    const storage = new MemoryStorageBackend()
    const eventBridge = new DownloadEventBridge()
    const engine = new HttpDownloadEngine(storage, eventBridge)

    const job: DownloadJob = {
      id: 'job-pause-resume',
      url: `${serverBaseUrl}/media/slow.mp4`,
      metadata: {
        id: 'slow-resumable-1',
        title: 'Slow Stream',
        author: 'Local Server',
        durationSeconds: 10,
        thumbnailUrl: '',
        sourceUrl: `${serverBaseUrl}/media/slow.mp4`,
        provider: 'generic',
        isPlaylist: false,
        availableFormats: [],
      },
      options: DEFAULT_DOWNLOAD_OPTIONS,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: testPayload.length,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      canResume: true,
      playlistId: null,
      playlistIndex: null,
    }

    let currentStatus: DownloadStatus | null = null
    eventBridge.onJobStatusChange((e) => {
      if (e.jobId === job.id) currentStatus = e.status
    })

    // Start download
    await engine.start(job)
    await new Promise((r) => setTimeout(r, 60))

    // Pause download
    await engine.pause(job.id)
    expect(currentStatus).toBe('paused')

    // Confirm partial file exists and has the 1024 initial bytes
    const allFiles = storage.listFiles()
    const partFile = allFiles.find((f) => f.endsWith('.part'))
    expect(partFile).toBeDefined()
    const partialSize = await storage.getFileSize(partFile!)
    expect(partialSize).toBe(1024)

    // Resume download via engine.start(job) with canResume = true
    job.canResume = true
    await engine.start(job)
    await new Promise((r) => setTimeout(r, 150))

    expect(currentStatus).toBe('completed')
    // After complete, part file deleted and final file matches total payload
    expect(storage.listFiles().filter((f) => f.endsWith('.part')).length).toBe(0)
    const finalFile = storage.listFiles().find((f) => f.endsWith('.mp4'))
    expect(finalFile).toBeDefined()
    expect(await storage.getFileSize(finalFile!)).toBe(testPayload.length)
  })

  it('retries failed job after transient server error', async () => {
    const storage = new MemoryStorageBackend()
    const eventBridge = new DownloadEventBridge()
    const engine = new HttpDownloadEngine(storage, eventBridge)

    const job: DownloadJob = {
      id: 'job-retry-test',
      url: `${serverBaseUrl}/error/flaky.mp4`,
      metadata: {
        id: 'flaky-1',
        title: 'Flaky Stream',
        author: 'Local Server',
        durationSeconds: 10,
        thumbnailUrl: '',
        sourceUrl: `${serverBaseUrl}/error/flaky.mp4`,
        provider: 'generic',
        isPlaylist: false,
        availableFormats: [],
      },
      options: DEFAULT_DOWNLOAD_OPTIONS,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: testPayload.length,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      playlistId: null,
      playlistIndex: null,
    }

    let statusList: DownloadStatus[] = []
    let lastError: any = null
    eventBridge.onJobStatusChange((e) => {
      if (e.jobId === job.id) {
        statusList.push(e.status)
        if (e.error) lastError = e.error
      }
    })

    // First attempt fails with 503
    await engine.start(job)
    await new Promise((r) => setTimeout(r, 80))

    expect(statusList[statusList.length - 1]).toBe('failed')
    expect(lastError?.code).toBe('ERR_SERVER_ERROR')
    expect(lastError?.retryable).toBe(true)

    // Retry job (second attempt succeeds)
    await engine.start(job)
    await new Promise((r) => setTimeout(r, 120))

    expect(statusList[statusList.length - 1]).toBe('completed')
  })

  it('handles request timeout with ERR_TIMEOUT and marks retryable', async () => {
    const storage = new MemoryStorageBackend()
    const eventBridge = new DownloadEventBridge()
    // Configure engine with short 60ms timeout
    const engine = new HttpDownloadEngine(storage, eventBridge, undefined, { requestTimeoutMs: 60 })

    const job: DownloadJob = {
      id: 'job-timeout-test',
      url: `${serverBaseUrl}/media/hanging.mp4`,
      metadata: {
        id: 'hanging-1',
        title: 'Hanging Endpoint',
        author: 'Local Server',
        durationSeconds: 10,
        thumbnailUrl: '',
        sourceUrl: `${serverBaseUrl}/media/hanging.mp4`,
        provider: 'generic',
        isPlaylist: false,
        availableFormats: [],
      },
      options: DEFAULT_DOWNLOAD_OPTIONS,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 1000,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      playlistId: null,
      playlistIndex: null,
    }

    let failedEvent: any = null
    eventBridge.onJobStatusChange((e) => {
      if (e.jobId === job.id && e.status === 'failed') {
        failedEvent = e
      }
    })

    await engine.start(job)
    await new Promise((r) => setTimeout(r, 150))

    expect(failedEvent).toBeDefined()
    expect(failedEvent.status).toBe('failed')
    expect(failedEvent.error?.code).toBe('ERR_TIMEOUT')
    expect(failedEvent.error?.retryable).toBe(true)
  })
})
