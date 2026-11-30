import type { AnalysisResult, SourceAdapter } from '../contracts/source-adapter'
import type { MediaFormatOption, VideoMetadata } from '@/domain/models/download-job'
import type { MediaFormat, QualityPreset } from '@/domain/models/download-options'
import type { DownloadPermissionResult, ProviderCapabilities } from '@/domain/models/provider-capabilities'
import { DownloadDomainError } from '@/domain/models/errors'
import { classifyMediaUrl, sanitizeFilename } from '@/utils/url-validator'

const COMMON_MEDIA_EXTENSIONS = new Set([
  'mp4',
  'webm',
  'mkv',
  'mp3',
  'm4a',
  'wav',
  'flac',
  'ogg',
  'opus',
  'aac',
])

export class HttpMediaSourceAdapter implements SourceAdapter {
  public readonly id = 'http-media-adapter'
  public readonly name = 'Direct HTTP/HTTPS Media Provider'
  public readonly isMock = false

  public readonly capabilities: ProviderCapabilities = {
    canAnalyze: true,
    canDownload: true,
    canPauseResume: true,
    supportsPlaylists: false,
    requiresAuth: false,
    supportedSchemes: ['http:', 'https:'],
    supportedMediaTypes: ['video', 'audio'],
    complianceNotice:
      'Permitted direct HTTP/HTTPS media transport for authorized, public domain, Creative Commons, or user-hosted media files.',
  }

  public canHandle(url: string): boolean {
    const classification = classifyMediaUrl(url)
    if (!classification.isValid) return false

    // Explicitly do NOT handle YouTube links with this adapter; YouTubeAdapter handles them
    if (classification.provider === 'youtube') return false

    try {
      const parsed = new URL(classification.normalizedUrl)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false

      const pathname = parsed.pathname.toLowerCase()
      const ext = pathname.split('.').pop()
      if (ext && COMMON_MEDIA_EXTENSIONS.has(ext)) {
        return true
      }

      // If no file extension, we still allow probe if it's a valid HTTP URL
      return true
    } catch {
      return false
    }
  }

  public async analyze(url: string, signal?: AbortSignal): Promise<AnalysisResult> {
    const classification = classifyMediaUrl(url)
    if (!classification.isValid) {
      throw new DownloadDomainError(
        'Invalid media URL provided for analysis',
        'validation',
        'ERR_INVALID_URL',
        false,
      )
    }

    const targetUrl = classification.normalizedUrl
    let parsed: URL
    try {
      parsed = new URL(targetUrl)
    } catch {
      throw new DownloadDomainError(
        `Malformed URL: ${targetUrl}`,
        'validation',
        'ERR_INVALID_URL',
        false,
      )
    }

    let headResponse: Response | null = null
    let responseHeaders: Headers = new Headers()

    try {
      headResponse = await fetch(targetUrl, {
        method: 'HEAD',
        signal,
        headers: {
          'User-Agent': 'MediaFlow-Engine/2.0',
        },
      })

      if (headResponse.ok) {
        responseHeaders = headResponse.headers
      } else if (headResponse.status === 405 || headResponse.status === 501) {
        // Some servers reject HEAD, try a GET with Range: bytes=0-0
        const getProbe = await fetch(targetUrl, {
          method: 'GET',
          signal,
          headers: {
            Range: 'bytes=0-0',
            'User-Agent': 'MediaFlow-Engine/2.0',
          },
        })
        responseHeaders = getProbe.headers
      } else if (headResponse.status === 404) {
        throw new DownloadDomainError(
          `Media resource not found (404) at ${targetUrl}`,
          'network',
          'ERR_CONTENT_UNAVAILABLE',
          false,
        )
      } else if (headResponse.status === 403 || headResponse.status === 401) {
        throw new DownloadDomainError(
          `Access denied (${headResponse.status}) for ${targetUrl}`,
          'network',
          'ERR_ACCESS_DENIED',
          false,
          'Resource requires credentials or token authorization.',
        )
      } else {
        throw new DownloadDomainError(
          `Server responded with HTTP ${headResponse.status} during analysis`,
          'network',
          'ERR_SERVER_ERROR',
          headResponse.status >= 500,
        )
      }
    } catch (err: unknown) {
      if (err instanceof DownloadDomainError) throw err
      if (err instanceof Error && err.name === 'AbortError') {
        throw new DownloadDomainError(
          'Media analysis was canceled by user request',
          'canceled',
          'ERR_ANALYSIS_ABORTED',
          false,
        )
      }
      throw new DownloadDomainError(
        `Network connection failed while analyzing ${targetUrl}: ${err instanceof Error ? err.message : String(err)}`,
        'network',
        'ERR_NETWORK_FAILURE',
        true,
      )
    }

    const contentType = responseHeaders.get('content-type')?.toLowerCase() || 'application/octet-stream'
    const contentLengthHeader = responseHeaders.get('content-length')
    const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : null
    const acceptRanges = responseHeaders.get('accept-ranges')?.toLowerCase() === 'bytes'

    // Determine filename & title
    const contentDisposition = responseHeaders.get('content-disposition') || ''
    let filename = ''
    const match = /filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i.exec(contentDisposition)
    if (match && match[1]) {
      filename = decodeURIComponent(match[1])
    } else {
      const segments = parsed.pathname.split('/').filter(Boolean)
      filename = segments[segments.length - 1] || 'media_download'
    }

    filename = sanitizeFilename(filename)
    const ext = filename.split('.').pop()?.toLowerCase() || ''
    const isAudio =
      contentType.startsWith('audio/') ||
      ['mp3', 'm4a', 'wav', 'flac', 'opus', 'aac', 'ogg'].includes(ext)

    const format: MediaFormat = (
      ['mp4', 'mkv', 'webm', 'mp3', 'm4a', 'flac', 'opus'].includes(ext) ? ext : isAudio ? 'mp3' : 'mp4'
    ) as MediaFormat

    const quality: QualityPreset = isAudio ? '320kbps' : '1080p'

    const availableFormats: MediaFormatOption[] = [
      {
        format,
        quality,
        container: ext || format,
        hasAudio: true,
        hasVideo: !isAudio,
        estimatedSizeBytes: totalBytes ?? undefined,
        resolution: isAudio ? undefined : 'Direct Stream',
        bitrateKbps: isAudio ? 320 : undefined,
      },
    ]

    const metadata: VideoMetadata = {
      id: `http-${Math.abs(hashString(targetUrl)).toString(36)}`,
      title: filename.replace(/\.[^/.]+$/, '') || 'Direct Media File',
      author: parsed.hostname,
      durationSeconds: 0,
      thumbnailUrl: isAudio
        ? 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=480&q=80'
        : 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=480&q=80',
      sourceUrl: targetUrl,
      provider: 'generic',
      isPlaylist: false,
      availableFormats,
      description: `Direct media stream from ${parsed.hostname}. MIME: ${contentType}. Range Resume: ${acceptRanges ? 'Supported' : 'Not supported by server'}.`,
    }

    return metadata
  }

  public validateDownloadPermission(_job: unknown): DownloadPermissionResult {
    return {
      permitted: true,
      code: 'PERMITTED',
      reason: 'Direct HTTP/HTTPS stream authorized under standard transport.',
    }
  }
}

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return hash
}
