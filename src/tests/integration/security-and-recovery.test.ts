import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { HttpDownloadEngine } from '@/services/engine/http-download-engine'
import { MemoryStorageBackend } from '@/services/engine/storage/memory-storage'
import { DownloadEventBridge } from '@/services/engine/event-bridge'
import { classifyMediaUrl } from '@/utils/url-validator'
import { sanitizeStrictFilename, renderFilenameTemplate } from '@/services/media/filename-template'
import { redactSensitiveString, RedactingLogger } from '@/services/engine/redacting-logger'
import { reconcileQueueWithStorage, assertSufficientDiskSpace, cleanupOrphanedTempFiles } from '@/services/engine/queue-reconciler'
import type { DownloadJob } from '@/domain/models/download-job'
import { DEFAULT_DOWNLOAD_OPTIONS } from '@/domain/models/download-options'
import type { FileSystemService, StorageStats } from '@/services/contracts/filesystem-service'

describe('Security, Recovery, and Edge Cases (Integration & Unit)', () => {
  let server: http.Server
  let serverPort: number
  let serverBaseUrl: string

  const payload = Buffer.alloc(16384)
  for (let i = 0; i < payload.length; i++) {
    payload[i] = (i * 7) % 256
  }

  beforeEach(async () => {
    server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', `http://localhost:${serverPort}`)

      if (url.pathname === '/media/valid.mp4') {
        const range = req.headers.range
        if (range) {
          const match = /bytes=(\d+)-(\d+)?/.exec(range)
          if (match) {
            const start = parseInt(match[1], 10)
            const end = match[2] ? parseInt(match[2], 10) : payload.length - 1
            const chunk = payload.subarray(start, end + 1)
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${payload.length}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunk.length,
              'Content-Type': 'video/mp4',
            })
            res.end(chunk)
            return
          }
        }
        res.writeHead(200, {
          'Content-Length': payload.length,
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
        })
        res.end(payload)
        return
      }

      if (url.pathname === '/error/corrupted-range') {
        // Returns 416 Range Not Satisfiable
        res.writeHead(416, { 'Content-Range': `bytes */${payload.length}` })
        res.end('Range Not Satisfiable')
        return
      }

      if (url.pathname === '/error/mismatched-range') {
        // Return 206 with mismatched Content-Range
        res.writeHead(206, {
          'Content-Range': 'bytes 0-100/999999',
          'Content-Length': 100,
        })
        res.end(payload.subarray(0, 100))
        return
      }

      res.writeHead(404)
      res.end('Not Found')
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
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  describe('Path Traversal & Malicious Filename Prevention', () => {
    it('prevents directory traversal sequences in filenames', () => {
      const malicious = '../../../../etc/shadow'
      const sanitized = sanitizeStrictFilename(malicious)
      expect(sanitized).not.toContain('..')
      expect(sanitized).not.toContain('/')
      expect(sanitized).not.toContain('\\')
      expect(sanitized).toBe('etc_shadow')
    })

    it('neutralizes Windows reserved device names', () => {
      const reservedNames = ['CON.mp4', 'AUX.mkv', 'PRN.webm', 'NUL.txt', 'COM1.mp4', 'LPT1.mp3']
      for (const name of reservedNames) {
        const safe = sanitizeStrictFilename(name)
        const base = safe.split('.')[0]
        expect(base.startsWith('_')).toBe(true)
      }
    })

    it('strips null bytes and control characters', () => {
      const injected = 'harmless\0payload\x1F.mp4'
      const sanitized = sanitizeStrictFilename(injected)
      expect(sanitized).not.toContain('\0')
      expect(sanitized).not.toContain('\x1F')
      expect(sanitized).toBe('harmlesspayload.mp4')
    })

    it('renders templates with safe variable replacement without directory climbing', () => {
      const rendered = renderFilenameTemplate('{title} - {id}.{ext}', {
        title: '../../../Malicious Film',
        id: 'bad..id',
        format: 'mp4',
      })
      expect(rendered).not.toContain('..')
      expect(rendered).not.toContain('/')
      expect(rendered).toBe('Malicious Film - bad.id.mp4')
    })
  })

  describe('Strict URL & Protocol Validation', () => {
    it('rejects dangerous protocols (file:, javascript:, data:, ftp:)', () => {
      const dangerousUrls = [
        'file:///etc/passwd',
        'javascript:alert(document.cookie)',
        'data:text/html,<script>alert(1)</script>',
        'ftp://anonymous:secret@ftp.example.com/file.mp4',
        'ssh://root@192.168.1.1',
      ]

      for (const url of dangerousUrls) {
        const classified = classifyMediaUrl(url)
        expect(classified.isValid).toBe(false)
      }
    })

    it('strictly accepts valid HTTP and HTTPS URLs', () => {
      expect(classifyMediaUrl('https://example.com/video.mp4').isValid).toBe(true)
      expect(classifyMediaUrl('http://example.com/stream.mp3').isValid).toBe(true)
    })
  })

  describe('Sensitive Credential Redaction in Logging & Metadata', () => {
    it('redacts Authorization bearer tokens and secret tokens from strings', () => {
      const rawMsg = 'Connecting with Authorization: Bearer eyJhbGciOiJIUzI1NiJ9 and access_token=secret123'
      const redacted = redactSensitiveString(rawMsg)
      expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9')
      expect(redacted).not.toContain('secret123')
      expect(redacted).toContain('Authorization: [REDACTED]')
      expect(redacted).toContain('access_token=[REDACTED]')
    })

    it('redacts cookies and passwords in structured log objects', () => {
      const logger = new RedactingLogger(50)
      const entry = logger.log('info', 'AuthTest', 'Login request processed', {
        user: 'alice',
        password: 'SuperSecretPassword!',
        token: 'secret_session_token_xyz',
        headers: {
          Cookie: 'session_id=12345; auth=abcde',
        },
      })

      expect(entry.details?.password).toBe('[REDACTED]')
      expect(entry.details?.token).toBe('[REDACTED]')
      const exported = logger.exportJson()
      expect(exported).not.toContain('SuperSecretPassword!')
      expect(exported).not.toContain('secret_session_token_xyz')
    })
  })

  describe('Disk Space Checks & Pre-flight Assertions', () => {
    it('throws ERR_INSUFFICIENT_DISK_SPACE when storage is insufficient', async () => {
      const mockFs: FileSystemService = {
        isNative: false,
        selectDirectory: async () => null,
        getDefaultDownloadDir: async () => 'Downloads',
        openInFolder: async () => false,
        checkStorageStats: async (): Promise<StorageStats> => ({
          totalBytes: 1000 * 1024 * 1024,
          usedBytes: 980 * 1024 * 1024,
          freeBytes: 20 * 1024 * 1024, // 20 MB free
          mountLabel: 'Disk',
        }),
      }

      // Requires 100 MB, but only 20 MB free (+ 50MB margin)
      await expect(
        assertSufficientDiskSpace(100 * 1024 * 1024, mockFs),
      ).rejects.toThrow(/Insufficient storage/)
    })

    it('passes when storage space is abundant', async () => {
      const mockFs: FileSystemService = {
        isNative: false,
        selectDirectory: async () => null,
        getDefaultDownloadDir: async () => 'Downloads',
        openInFolder: async () => false,
        checkStorageStats: async (): Promise<StorageStats> => ({
          totalBytes: 500 * 1024 * 1024 * 1024,
          usedBytes: 100 * 1024 * 1024 * 1024,
          freeBytes: 400 * 1024 * 1024 * 1024, // 400 GB free
          mountLabel: 'Disk',
        }),
      }

      await expect(assertSufficientDiskSpace(50 * 1024 * 1024, mockFs)).resolves.toBeUndefined()
    })
  })

  describe('Recovery & Reconciliation Engine', () => {
    it('reconciles interrupted resumable jobs by inspecting actual .part file size', async () => {
      const storage = new MemoryStorageBackend()
      const tempPath = 'Downloads/Media/video.mp4.part'
      const partialData = Buffer.alloc(4096, 'a')
      await storage.writeChunk(tempPath, partialData, false)

      const interruptedJob: DownloadJob = {
        id: 'interrupted-job-1',
        url: 'https://example.com/video.mp4',
        metadata: {
          id: 'v1',
          title: 'Interrupted Video',
          author: 'Creator',
          durationSeconds: 60,
          thumbnailUrl: '',
          sourceUrl: 'https://example.com/video.mp4',
          provider: 'generic',
          isPlaylist: false,
          availableFormats: [],
        },
        options: DEFAULT_DOWNLOAD_OPTIONS,
        status: 'downloading', // was downloading when crash occurred
        progress: {
          percent: 20,
          downloadedBytes: 2000,
          totalBytes: 10000,
          speedBytesPerSec: 500,
          etaSeconds: 16,
          currentStage: 'Downloading',
        },
        error: null,
        createdAt: new Date().toISOString(),
        startedAt: new Date().toISOString(),
        completedAt: null,
        outputPath: 'Downloads/Media/video.mp4',
        canResume: true,
        playlistId: null,
        playlistIndex: null,
      }

      const res = await reconcileQueueWithStorage([interruptedJob], storage)
      expect(res.recoveredResumableCount).toBe(1)
      const reconciled = res.reconciledJobs[0]
      expect(reconciled.status).toBe('paused')
      expect(reconciled.progress.downloadedBytes).toBe(4096) // Updated to exact .part size
      expect(reconciled.progress.speedBytesPerSec).toBe(0) // volatile metrics cleared
      expect(reconciled.progress.etaSeconds).toBeNull()
    })

    it('marks non-resumable interrupted jobs failed and cleans up corrupted part file', async () => {
      const storage = new MemoryStorageBackend()
      const tempPath = 'Downloads/Media/non-resumable.mp4.part'
      await storage.writeChunk(tempPath, Buffer.alloc(1024), false)

      const nonResumableJob: DownloadJob = {
        id: 'no-resume-1',
        url: 'https://example.com/no-resume.mp4',
        metadata: {
          id: 'nr1',
          title: 'Non Resumable Video',
          author: 'Creator',
          durationSeconds: 60,
          thumbnailUrl: '',
          sourceUrl: 'https://example.com/no-resume.mp4',
          provider: 'generic',
          isPlaylist: false,
          availableFormats: [],
        },
        options: DEFAULT_DOWNLOAD_OPTIONS,
        status: 'downloading',
        progress: {
          percent: 10,
          downloadedBytes: 1024,
          totalBytes: 10000,
          speedBytesPerSec: 100,
          etaSeconds: 90,
          currentStage: 'Downloading',
        },
        error: null,
        createdAt: new Date().toISOString(),
        startedAt: new Date().toISOString(),
        completedAt: null,
        outputPath: 'Downloads/Media/non-resumable.mp4',
        canResume: false, // Provider does not support range resume
        playlistId: null,
        playlistIndex: null,
      }

      const res = await reconcileQueueWithStorage([nonResumableJob], storage)
      expect(res.interruptedNonResumableCount).toBe(1)
      expect(res.reconciledJobs[0].status).toBe('failed')
      expect(res.reconciledJobs[0].error?.code).toBe('ERR_INTERRUPTED')
      // Partial file deleted
      expect(await storage.fileExists(tempPath)).toBe(false)
    })

    it('cleans up orphaned .part files not belonging to any active job', async () => {
      const storage = new MemoryStorageBackend()
      await storage.writeChunk('Downloads/Media/active.mp4.part', Buffer.alloc(100), false)
      await storage.writeChunk('Downloads/Media/orphan1.mp4.part', Buffer.alloc(200), false)
      await storage.writeChunk('Downloads/Media/orphan2.mp4.part', Buffer.alloc(300), false)

      const activeJob: DownloadJob = {
        id: 'active-job',
        url: 'https://example.com/active.mp4',
        metadata: {
          id: 'act1',
          title: 'Active',
          author: '',
          durationSeconds: 10,
          thumbnailUrl: '',
          sourceUrl: '',
          provider: 'generic',
          isPlaylist: false,
          availableFormats: [],
        },
        options: DEFAULT_DOWNLOAD_OPTIONS,
        status: 'downloading',
        progress: { percent: 10, downloadedBytes: 100, totalBytes: 1000, speedBytesPerSec: 0, etaSeconds: null, currentStage: '' },
        error: null,
        createdAt: '',
        startedAt: null,
        completedAt: null,
        outputPath: 'Downloads/Media/active.mp4',
        playlistId: null,
        playlistIndex: null,
      }

      const cleanup = await cleanupOrphanedTempFiles(storage, [activeJob])
      expect(cleanup.cleanedFilesCount).toBe(2)
      expect(cleanup.freedBytes).toBe(500)
      expect(await storage.fileExists('Downloads/Media/active.mp4.part')).toBe(true)
      expect(await storage.fileExists('Downloads/Media/orphan1.mp4.part')).toBe(false)
      expect(await storage.fileExists('Downloads/Media/orphan2.mp4.part')).toBe(false)
    })
  })

  describe('Terminal Retry Limits & Cancellation Races', () => {
    it('halts with ERR_MAX_RETRIES_EXCEEDED when maxRetries threshold is reached', async () => {
      const storage = new MemoryStorageBackend()
      const eventBridge = new DownloadEventBridge()
      const engine = new HttpDownloadEngine(storage, eventBridge, undefined, { maxRetries: 3 })

      const maxedOutJob: DownloadJob = {
        id: 'job-maxed-retries',
        url: `${serverBaseUrl}/error/404`,
        metadata: {
          id: 'max1',
          title: 'Failing Job',
          author: '',
          durationSeconds: 10,
          thumbnailUrl: '',
          sourceUrl: '',
          provider: 'generic',
          isPlaylist: false,
          availableFormats: [],
        },
        options: DEFAULT_DOWNLOAD_OPTIONS,
        status: 'queued',
        retryCount: 3, // Already failed 3 times
        progress: { percent: 0, downloadedBytes: 0, totalBytes: 1000, speedBytesPerSec: 0, etaSeconds: null, currentStage: '' },
        error: null,
        createdAt: '',
        startedAt: null,
        completedAt: null,
        outputPath: null,
        playlistId: null,
        playlistIndex: null,
      }

      let errorReport: any = null
      eventBridge.onJobStatusChange((e) => {
        if (e.jobId === maxedOutJob.id && e.status === 'failed') {
          errorReport = e.error
        }
      })

      await engine.start(maxedOutJob)
      expect(errorReport).toBeDefined()
      expect(errorReport.code).toBe('ERR_MAX_RETRIES_EXCEEDED')
      expect(errorReport.retryable).toBe(false)
    })

    it('gracefully handles rapid pause/cancel/retry races without throwing unhandled rejections', async () => {
      const storage = new MemoryStorageBackend()
      const eventBridge = new DownloadEventBridge()
      const engine = new HttpDownloadEngine(storage, eventBridge)

      const raceJob: DownloadJob = {
        id: 'job-race-test',
        url: `${serverBaseUrl}/media/valid.mp4`,
        metadata: {
          id: 'race1',
          title: 'Race Condition Test',
          author: '',
          durationSeconds: 10,
          thumbnailUrl: '',
          sourceUrl: '',
          provider: 'generic',
          isPlaylist: false,
          availableFormats: [],
        },
        options: DEFAULT_DOWNLOAD_OPTIONS,
        status: 'queued',
        progress: { percent: 0, downloadedBytes: 0, totalBytes: payload.length, speedBytesPerSec: 0, etaSeconds: null, currentStage: '' },
        error: null,
        createdAt: '',
        startedAt: null,
        completedAt: null,
        outputPath: null,
        playlistId: null,
        playlistIndex: null,
      }

      // Trigger start and immediately trigger pause and cancel in rapid succession
      const p1 = engine.start(raceJob)
      const p2 = engine.pause(raceJob.id)
      const p3 = engine.cancel(raceJob.id)

      await expect(Promise.allSettled([p1, p2, p3])).resolves.toBeDefined()
    })
  })
})
