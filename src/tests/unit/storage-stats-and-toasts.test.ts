import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WebFileSystemService } from '@/services/filesystem/web-filesystem-service'
import { assertSufficientDiskSpace } from '@/services/engine/queue-reconciler'
import { useUIStore } from '@/state/ui-store'
import { useDownloadStore } from '@/state/download-store'
import type { DownloadJob } from '@/domain/models/download-job'

describe('Storage Stats and Error Recovery Verification', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useUIStore.setState({ toasts: [] })
  })

  it('correctly parses real filesystem stats from server endpoint if available', async () => {
    const mockStats = {
      totalBytes: 250 * 1024 * 1024 * 1024,
      usedBytes: 50 * 1024 * 1024 * 1024,
      freeBytes: 200 * 1024 * 1024 * 1024,
      mountLabel: 'Local Drive (D:)',
    }

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockStats,
    } as Response)

    const fsService = new WebFileSystemService()
    const stats = await fsService.checkStorageStats('D:/Media')

    expect(stats.freeBytes).toBe(200 * 1024 * 1024 * 1024)
    expect(stats.totalBytes).toBe(250 * 1024 * 1024 * 1024)
    expect(stats.mountLabel).toBe('Local Drive (D:)')
  })

  it('safely handles browser navigator.storage.estimate with 0 usage without collapsing freeBytes to 0', async () => {
    // Simulate server fetch failing so it drops to navigator.storage fallback
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Server unavailable'))

    // Mock navigator.storage.estimate with usage = 0 and quota = 26 GB
    const mockEstimate = {
      quota: 26 * 1024 * 1024 * 1024,
      usage: 0,
    }

    const mockStorage = {
      estimate: vi.fn().mockResolvedValue(mockEstimate),
    }

    Object.defineProperty(globalThis.navigator, 'storage', {
      value: mockStorage,
      configurable: true,
      writable: true,
    })

    const fsService = new WebFileSystemService()
    const stats = await fsService.checkStorageStats()

    // Must NOT be 0 B
    expect(stats.freeBytes).toBeGreaterThan(0)
    expect(stats.freeBytes).toBe(26 * 1024 * 1024 * 1024)
  })

  it('assertSufficientDiskSpace succeeds when ample disk space is present', async () => {
    const mockFsService = {
      isNative: false,
      selectDirectory: vi.fn(),
      getDefaultDownloadDir: vi.fn(),
      checkStorageStats: vi.fn().mockResolvedValue({
        totalBytes: 500 * 1024 * 1024 * 1024,
        freeBytes: 200 * 1024 * 1024 * 1024, // 200 GB
        usedBytes: 300 * 1024 * 1024 * 1024,
        mountLabel: 'Local Disk',
      }),
      openInFolder: vi.fn(),
    }

    // 35 MB required download
    await expect(
      assertSufficientDiskSpace(35 * 1024 * 1024, mockFsService, 'D:/Downloads'),
    ).resolves.toBeUndefined()
  })

  it('prevents duplicate toast spam with identical title and description', () => {
    const { addToast } = useUIStore.getState()

    // Dispatch 20 identical toasts
    for (let i = 0; i < 20; i++) {
      addToast({
        title: 'Download Failed',
        description: 'Insufficient storage: Required 35 MB, but only 0 B is available on drive.',
        type: 'error',
      })
    }

    // Must have deduplicated to only 1 visible toast
    const toasts = useUIStore.getState().toasts
    expect(toasts.length).toBe(1)
  })

  it('caps maximum visible toasts to 4 to eliminate screen flooding', () => {
    const { addToast } = useUIStore.getState()

    // Add 10 distinct toasts
    for (let i = 0; i < 10; i++) {
      addToast({
        title: `Download Notice ${i}`,
        description: `Different content ${i}`,
        type: 'info',
      })
    }

    const toasts = useUIStore.getState().toasts
    expect(toasts.length).toBeLessThanOrEqual(4)
  })

  it('retryAllFailed re-queues failed jobs with cleared errors and resets retryCount', async () => {
    const failedJob: DownloadJob = {
      id: 'job-test-retry-1',
      url: 'https://youtube.com/watch?v=123',
      metadata: {
        id: '123',
        title: 'Test Video 1',
        author: 'Creator',
        durationSeconds: 120,
        thumbnailUrl: '',
        sourceUrl: 'https://youtube.com/watch?v=123',
        provider: 'youtube',
        isPlaylist: false,
        availableFormats: [],
      },
      options: {
        format: 'mp4',
        quality: '1080p',
        mediaType: 'video',
        outputFolder: 'Downloads/Media',
        embedSubtitles: false,
        embedMetadata: false,
        audioOnly: false,
        collisionBehavior: 'rename',
        filenameTemplate: '{title}',
      },
      status: 'failed',
      retryCount: 3,
      error: {
        code: 'ERR_INSUFFICIENT_DISK_SPACE',
        message: 'Insufficient storage',
        category: 'filesystem',
        retryable: false,
        timestamp: new Date().toISOString(),
      },
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 35 * 1024 * 1024,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Failed',
      },
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      playlistId: null,
      playlistIndex: null,
    }

    useDownloadStore.setState({
      jobs: [failedJob],
      playlists: [],
    })

    await useDownloadStore.getState().retryAllFailed()

    const updated = useDownloadStore.getState().jobs[0]
    expect(['queued', 'downloading']).toContain(updated.status)
    expect(updated.error).toBeNull()
    expect(updated.retryCount).toBe(0)
  })
})
