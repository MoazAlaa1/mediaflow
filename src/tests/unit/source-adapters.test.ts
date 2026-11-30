import { describe, it, expect, beforeEach } from 'vitest'
import { HttpMediaSourceAdapter } from '@/services/adapters/http-media-adapter'
import { YouTubeSourceAdapter } from '@/services/adapters/youtube-adapter'
import { PlaylistManifestAdapter } from '@/services/adapters/playlist-manifest-adapter'
import { ProviderRegistry } from '@/services/adapters/provider-registry'
import { DownloadDomainError } from '@/domain/models/errors'

describe('Source Adapters & Provider Capabilities', () => {
  let registry: ProviderRegistry

  beforeEach(() => {
    registry = new ProviderRegistry()
    registry.register(new YouTubeSourceAdapter())
    registry.register(new PlaylistManifestAdapter())
    registry.register(new HttpMediaSourceAdapter())
  })

  describe('HttpMediaSourceAdapter', () => {
    const adapter = new HttpMediaSourceAdapter()

    it('has explicit capabilities declared', () => {
      expect(adapter.capabilities.canAnalyze).toBe(true)
      expect(adapter.capabilities.canDownload).toBe(true)
      expect(adapter.capabilities.canPauseResume).toBe(true)
      expect(adapter.capabilities.supportsPlaylists).toBe(false)
      expect(adapter.capabilities.requiresAuth).toBe(false)
    })

    it('identifies direct HTTP/HTTPS media URLs and rejects YouTube links', () => {
      expect(adapter.canHandle('https://cdn.example.com/audio/song.mp3')).toBe(true)
      expect(adapter.canHandle('https://media.org/video/sample.mp4')).toBe(true)
      expect(adapter.canHandle('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(false)
      expect(adapter.canHandle('ftp://invalid.com/file.mp4')).toBe(false)
    })

    it('supports cancellation during analysis via AbortSignal', async () => {
      const controller = new AbortController()
      controller.abort()

      await expect(
        adapter.analyze('https://example.com/media.mp4', controller.signal),
      ).rejects.toThrow(DownloadDomainError)
    })
  })

  describe('YouTubeSourceAdapter', () => {
    const adapter = new YouTubeSourceAdapter()

    it('has explicit capabilities reflecting platform policies', () => {
      expect(adapter.capabilities.canAnalyze).toBe(true)
      expect(adapter.capabilities.canDownload).toBe(false)
      expect(adapter.capabilities.supportsPlaylists).toBe(true)
      expect(adapter.capabilities.requiresAuth).toBe(true)
      expect(adapter.capabilities.complianceNotice).toContain('Terms of Service')
    })

    it('identifies standard YouTube videos, shorts, and playlists', () => {
      expect(adapter.canHandle('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true)
      expect(adapter.canHandle('https://youtu.be/dQw4w9WgXcQ')).toBe(true)
      expect(adapter.canHandle('https://youtube.com/shorts/3xyz123')).toBe(true)
      expect(adapter.canHandle('https://www.youtube.com/playlist?list=PL12345')).toBe(true)
      expect(adapter.canHandle('https://example.com/file.mp4')).toBe(false)
    })

    it('strictly denies arbitrary download permission and explains restrictions without faking', () => {
      const permission = adapter.validateDownloadPermission({} as any)
      expect(permission.permitted).toBe(false)
      expect(permission.code).toBe('RESTRICTED_PLATFORM')
      expect(permission.reason).toContain('Terms of Service')
      expect(permission.reason).toContain('access controls')
    })

    it('allows download permission when skipPolicyRestriction is explicitly enabled by the user', () => {
      const permission = adapter.validateDownloadPermission({
        options: { skipPolicyRestriction: true },
      } as any)
      expect(permission.permitted).toBe(true)
    })
  })

  describe('PlaylistManifestAdapter', () => {
    const adapter = new PlaylistManifestAdapter()

    it('declares playlist capabilities', () => {
      expect(adapter.capabilities.supportsPlaylists).toBe(true)
      expect(adapter.capabilities.canDownload).toBe(true)
    })

    it('handles manifest and json playlist URLs', () => {
      expect(adapter.canHandle('https://example.com/feed.json')).toBe(true)
      expect(adapter.canHandle('https://example.com/podcast-manifest')).toBe(true)
      expect(adapter.canHandle('https://example.com/stream.m3u')).toBe(true)
    })
  })

  describe('ProviderRegistry', () => {
    it('resolves the correct adapter for various URLs', () => {
      const ytAdapter = registry.getAdapterForUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
      expect(ytAdapter.id).toBe('youtube-source-adapter')

      const httpAdapter = registry.getAdapterForUrl('https://archive.org/media/lecture.mp4')
      expect(httpAdapter.id).toBe('http-media-adapter')

      const playlistAdapter = registry.getAdapterForUrl('https://podcasts.org/series/manifest.json')
      expect(playlistAdapter.id).toBe('playlist-manifest-adapter')
    })

    it('throws ERR_UNSUPPORTED_SOURCE for unsupported protocols or malformed inputs', () => {
      expect(() => registry.getAdapterForUrl('gopher://old.server.com/test')).toThrow(
        DownloadDomainError,
      )
    })
  })
})
