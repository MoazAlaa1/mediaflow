import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkServerYtdlAvailable } from '@/services/engine/storage/disk-storage'
import { YouTubeSourceAdapter } from '@/services/adapters/youtube-adapter'
import { HttpDownloadEngine } from '@/services/engine/http-download-engine'
import { MemoryStorageBackend } from '@/services/engine/storage/memory-storage'
import { DownloadEventBridge } from '@/services/engine/event-bridge'
import { ProviderRegistry } from '@/services/adapters/provider-registry'
import { DEFAULT_DOWNLOAD_OPTIONS } from '@/domain/models/download-options'
import type { DownloadJob } from '@/domain/models/download-job'

describe('YtDlp Real Media Download Engine Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('correctly queries /api/ytdl/health to detect local yt-dlp backend availability', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'ok', ytdlp: true, ffmpegDir: 'C:\\ffmpeg\\bin' }),
    })
    globalThis.fetch = mockFetch

    const isAvailable = await checkServerYtdlAvailable('http://localhost:5173')
    expect(isAvailable).toBe(true)
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:5173/api/ytdl/health',
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('returns false for checkServerYtdlAvailable when health endpoint returns error', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'))

    const isAvailable = await checkServerYtdlAvailable('http://localhost:5173')
    expect(isAvailable).toBe(false)
  })

  it('YouTubeSourceAdapter transparently retrieves real playlist metadata via /api/ytdl/analyze', async () => {
    const realPlaylistPayload = {
      id: 'PLvLvlVqNQGHCUR2p0b8a0QpVjDUg50wQj',
      title: 'mini-RAG: From notebooks to PRODUCTION',
      author: 'Abu Bakr Soliman',
      playlistUrl: 'https://www.youtube.com/playlist?list=PLvLvlVqNQGHCUR2p0b8a0QpVjDUg50wQj',
      itemCount: 26,
      isPlaylist: true,
      items: [
        {
          id: 'Vv6e2Rb1Q6w',
          index: 1,
          title: 'mini-RAG | 01 | Introduction & Setup',
          author: 'Abu Bakr Soliman',
          durationSeconds: 351,
          thumbnailUrl: 'https://i.ytimg.com/vi/Vv6e2Rb1Q6w/hqdefault.jpg',
          sourceUrl: 'https://www.youtube.com/watch?v=Vv6e2Rb1Q6w',
          status: 'queued',
        },
        {
          id: '7QRPnAbVssg',
          index: 22,
          title: 'mini-RAG | 22 | App Deployment | Step 1/2',
          author: 'Abu Bakr Soliman',
          durationSeconds: 8226,
          thumbnailUrl: 'https://i.ytimg.com/vi/7QRPnAbVssg/hqdefault.jpg',
          sourceUrl: 'https://www.youtube.com/watch?v=7QRPnAbVssg',
          status: 'queued',
        },
      ],
    }

    globalThis.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/ytdl/analyze')) {
        return Promise.resolve({
          ok: true,
          json: async () => realPlaylistPayload,
        })
      }
      return Promise.reject(new Error(`Unhandled URL: ${url}`))
    })

    const adapter = new YouTubeSourceAdapter()
    const result = await adapter.analyze('https://www.youtube.com/playlist?list=PLvLvlVqNQGHCUR2p0b8a0QpVjDUg50wQj')

    expect(result.isPlaylist).toBe(true)
    if ('items' in result) {
      expect(result.title).toBe('mini-RAG: From notebooks to PRODUCTION')
      expect(result.author).toBe('Abu Bakr Soliman')
      expect(result.itemCount).toBe(26)
      expect(result.items[0].title).toBe('mini-RAG | 01 | Introduction & Setup')
      expect(result.items[1].durationSeconds).toBe(8226) // ~2h 17m
    }
  })

  it('guarantees that YouTube downloads never route to MDN sample videos (flower.mp4/friday.mp4)', async () => {
    const storage = new MemoryStorageBackend()
    const eventBridge = new DownloadEventBridge()
    const registry = new ProviderRegistry()
    registry.register(new YouTubeSourceAdapter())

    const engine = new HttpDownloadEngine(storage, eventBridge, registry)

    const job: DownloadJob = {
      id: 'job-verify-no-sample-streams',
      url: 'https://www.youtube.com/watch?v=Vv6e2Rb1Q6w',
      metadata: {
        id: 'Vv6e2Rb1Q6w',
        title: 'mini-RAG | 01 | Introduction',
        author: 'Abu Bakr Soliman',
        durationSeconds: 351,
        thumbnailUrl: '',
        sourceUrl: 'https://www.youtube.com/watch?v=Vv6e2Rb1Q6w',
        provider: 'youtube',
        isPlaylist: false,
        availableFormats: [],
      },
      options: {
        ...DEFAULT_DOWNLOAD_OPTIONS,
        skipPolicyRestriction: true,
      },
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 50 * 1024 * 1024,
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

    // Access private resolveEffectiveDownloadUrl via reflection
    const effectiveUrl = (engine as any).resolveEffectiveDownloadUrl(job)

    expect(effectiveUrl).toBe('https://www.youtube.com/watch?v=Vv6e2Rb1Q6w')
    expect(effectiveUrl).not.toContain('interactive-examples.mdn.mozilla.net')
    expect(effectiveUrl).not.toContain('flower.mp4')
    expect(effectiveUrl).not.toContain('friday.mp4')
  })
})
