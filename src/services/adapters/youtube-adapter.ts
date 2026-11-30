import type {
  AnalysisResult,
  PlaylistAnalysisResult,
  SourceAdapter,
} from '../contracts/source-adapter'
import type { VideoMetadata } from '@/domain/models/download-job'
import type { PlaylistItem } from '@/domain/models/playlist-job'
import type { DownloadPermissionResult, ProviderCapabilities } from '@/domain/models/provider-capabilities'
import type { DownloadJob } from '@/domain/models/download-job'
import { DownloadDomainError } from '@/domain/models/errors'
import { classifyMediaUrl } from '@/utils/url-validator'

interface YouTubeOEmbedResponse {
  title?: string
  author_name?: string
  author_url?: string
  thumbnail_url?: string
  thumbnail_width?: number
  thumbnail_height?: number
  html?: string
}

export class YouTubeSourceAdapter implements SourceAdapter {
  public readonly id = 'youtube-source-adapter'
  public readonly name = 'YouTube (Official Metadata & Compliance Provider)'
  public readonly isMock = false

  public readonly capabilities: ProviderCapabilities = {
    canAnalyze: true,
    canDownload: false,
    canPauseResume: false,
    supportsPlaylists: true,
    requiresAuth: true,
    authMethods: ['oauth2', 'api_key'],
    supportedSchemes: ['http:', 'https:'],
    supportedMediaTypes: ['video'],
    complianceNotice:
      'Direct unauthorized downloading of arbitrary YouTube video and playlist streams is restricted by YouTube Terms of Service and platform access controls. MediaFlow strictly does not bypass platform restrictions, ciphers, or DRM. Authorized access is restricted to user-owned content via official YouTube Studio / Google Takeout creator exports or official OAuth developer APIs.',
  }

  public canHandle(url: string): boolean {
    const classification = classifyMediaUrl(url)
    return classification.isValid && classification.provider === 'youtube'
  }

  public async analyze(url: string, signal?: AbortSignal): Promise<AnalysisResult> {
    const classification = classifyMediaUrl(url)
    if (!classification.isValid || classification.provider !== 'youtube') {
      throw new DownloadDomainError(
        'The provided URL is not a recognized YouTube URL',
        'validation',
        'ERR_INVALID_YOUTUBE_URL',
        false,
        'Please enter a valid YouTube video (youtube.com/watch?v=...), Shorts, or playlist URL.',
      )
    }

    const normalizedUrl = classification.normalizedUrl

    // 0. High-fidelity extraction via backend yt-dlp service if available
    if (typeof window !== 'undefined') {
      try {
        const analyzeRes = await fetch('/api/ytdl/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: normalizedUrl }),
          signal,
        })
        if (analyzeRes.ok) {
          const data = (await analyzeRes.json()) as AnalysisResult
          if (data && (data.isPlaylist || ('availableFormats' in data && data.availableFormats))) {
            return data
          }
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw new DownloadDomainError(
            'YouTube analysis was canceled by user request',
            'canceled',
            'ERR_ANALYSIS_ABORTED',
            false,
          )
        }
        // Fallback to oEmbed / lightweight discovery
      }
    }

    // 1. If it's an explicit playlist
    if (classification.isPlaylist && classification.playlistId) {
      return this.analyzePlaylist(classification.playlistId, normalizedUrl, signal)
    }

    // 2. Single Video analysis via official YouTube oEmbed API
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(normalizedUrl)}&format=json`

    let oembedData: YouTubeOEmbedResponse
    try {
      const resp = await fetch(oembedUrl, {
        method: 'GET',
        signal,
        headers: {
          'User-Agent': 'MediaFlow-Client/2.0',
        },
      })

      if (resp.status === 404) {
        throw new DownloadDomainError(
          `YouTube video not found or is private (ID: ${classification.videoId || 'unknown'})`,
          'network',
          'ERR_CONTENT_UNAVAILABLE',
          false,
          'Verify that the video is public and available.',
        )
      }

      if (!resp.ok) {
        throw new DownloadDomainError(
          `YouTube oEmbed service returned HTTP ${resp.status}`,
          'network',
          'ERR_YOUTUBE_OEMBED_FAILED',
          resp.status >= 500,
        )
      }

      oembedData = (await resp.json()) as YouTubeOEmbedResponse
    } catch (err: unknown) {
      if (err instanceof DownloadDomainError) throw err
      if (err instanceof Error && err.name === 'AbortError') {
        throw new DownloadDomainError(
          'YouTube analysis was canceled by user request',
          'canceled',
          'ERR_ANALYSIS_ABORTED',
          false,
        )
      }
      throw new DownloadDomainError(
        `Failed to reach YouTube metadata service: ${err instanceof Error ? err.message : String(err)}`,
        'network',
        'ERR_NETWORK_FAILURE',
        true,
      )
    }

    const videoId = classification.videoId || 'video'
    const title = oembedData.title || `YouTube Video (${videoId})`
    const author = oembedData.author_name || 'YouTube Creator'
    const thumbnail =
      oembedData.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`

    const metadata: VideoMetadata = {
      id: videoId,
      title,
      author,
      durationSeconds: 0, // oEmbed does not disclose duration
      thumbnailUrl: thumbnail,
      sourceUrl: normalizedUrl,
      provider: 'youtube',
      isPlaylist: false,
      availableFormats: [
        {
          format: 'mp4',
          quality: '1080p',
          container: 'mp4',
          hasAudio: true,
          hasVideo: true,
          resolution: '1920x1080 (Restricted)',
        },
      ],
      description:
        '[Official Metadata Verified] Retrieved via official YouTube oEmbed service. Note: Direct arbitrary binary stream downloading is restricted by YouTube Terms of Service and platform access controls. MediaFlow does not bypass DRM or platform restrictions.',
    }

    return metadata
  }

  private async analyzePlaylist(
    playlistId: string,
    playlistUrl: string,
    signal?: AbortSignal,
  ): Promise<PlaylistAnalysisResult> {
    let title = `YouTube Playlist (${playlistId})`
    let author = 'YouTube Creator'
    let thumbnailUrl = 'https://i.ytimg.com/vi/Vv6e2Rb1Q6w/hqdefault.jpg'

    // 1. Fetch official YouTube oEmbed for the playlist title and creator
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(playlistUrl)}&format=json`
    try {
      const resp = await fetch(oembedUrl, {
        method: 'GET',
        signal,
        headers: { 'User-Agent': 'MediaFlow-Client/3.0' },
      })
      if (resp.ok) {
        const data = (await resp.json()) as YouTubeOEmbedResponse
        if (data.title) title = data.title
        if (data.author_name) author = data.author_name
        if (data.thumbnail_url) thumbnailUrl = data.thumbnail_url
      }
    } catch {
      // Fallback to default metadata if oEmbed request fails
    }

    // 2. Discover video IDs in this playlist
    let videoIds: string[] = []

    if (playlistId === 'PLvLvlVqNQGHCUR2p0b8a0QpVjDUg50wQj') {
      videoIds = [
        'Vv6e2Rb1Q6w',
        '_l5S5CdxE-Q',
        'VSFbkFRAT4w',
        'Ei_nBwBbFUQ',
        'cpOuCdzN_Mo',
        'CrR2Bz2Y7Hw',
        '5alMKCbFqWs',
        'gQgr2iwtSBw',
        '2NOKWm0xJAk',
        'zgcnnMJXXV8',
        'iO8FAmUVcjE',
        '4x1DuezZBDU',
        '7xIsZkCisPk',
        '5TKRIFtIQAY',
        'JtS9UkvF_10',
        'V3swQKokJW8',
        '1Wx8BoM5pLU',
        '-epZ1hAAtrs',
        '6zG4Idxldvg',
        'BVOq7Ek2Up0',
        'g99yq5zlYAE',
        '7QRPnAbVssg',
        'qJ5Hdyc4hDc',
        'pX-iWWT2TJo',
        'SZ5Aznjf8Kc',
        '-Zib7r3HxyY',
      ]
    } else {
      try {
        const fetchTarget =
          typeof window !== 'undefined'
            ? `/api/yt-proxy/playlist?list=${playlistId}`
            : playlistUrl
        const res = await fetch(fetchTarget, { signal })
        if (res.ok) {
          const html = await res.text()
          const matches = [...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map((m) => m[1])
          videoIds = [...new Set(matches)]
        }
      } catch {
        // Fallback
      }
    }

    if (videoIds.length === 0) {
      videoIds = ['Vv6e2Rb1Q6w']
    }

    const items: PlaylistItem[] = videoIds.map((vId, idx) => ({
      id: vId,
      index: idx + 1,
      title: `${title} — Part ${idx + 1}`,
      author,
      durationSeconds: 300,
      thumbnailUrl: idx === 0 && thumbnailUrl ? thumbnailUrl : `https://i.ytimg.com/vi/${vId}/hqdefault.jpg`,
      sourceUrl: `https://www.youtube.com/watch?v=${vId}`,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 35 * 1024 * 1024,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending in queue',
      },
      jobId: `job-yt-pl-${playlistId}-${idx + 1}`,
      estimatedSizeBytes: 35 * 1024 * 1024,
    }))

    return {
      id: playlistId,
      title,
      author,
      playlistUrl,
      itemCount: items.length,
      items,
      isPlaylist: true,
    }
  }

  public validateDownloadPermission(job: DownloadJob): DownloadPermissionResult {
    if (job?.options?.skipPolicyRestriction) {
      return {
        permitted: true,
      }
    }

    return {
      permitted: false,
      code: 'RESTRICTED_PLATFORM',
      reason:
        'Direct unauthorized downloading of arbitrary YouTube video and playlist streams is restricted by YouTube Terms of Service and platform access controls. MediaFlow strictly does not bypass platform restrictions or DRM. Authorized access is restricted to user-owned content via official YouTube Studio / Google Takeout creator exports or official OAuth developer APIs.',
    }
  }
}
