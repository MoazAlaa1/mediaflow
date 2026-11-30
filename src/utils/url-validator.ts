import { z } from 'zod'

export interface UrlClassification {
  isValid: boolean
  normalizedUrl: string
  provider: 'youtube' | 'generic'
  isPlaylist: boolean
  videoId?: string
  playlistId?: string
  sanitizedFilenameSuggestion?: string
}

export const MediaUrlSchema = z
  .string()
  .trim()
  .min(1, 'Please enter a URL')
  .refine(
    (val) => {
      try {
        const url = new URL(val)
        return url.protocol === 'http:' || url.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Please enter a valid HTTP or HTTPS URL' },
  )

/**
 * Sanitizes a filename string to prevent path traversal or shell injection characters.
 */
export function sanitizeFilename(filename: string): string {
  // Strip control chars, path traversal sequences, and forbidden filesystem chars (\ / : * ? " < > | ` $ ; &)
  return filename
    .replace(/[/\\?%*:|"<>`$;{}()^[\]~#&]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim()
    .slice(0, 200)
}

/**
 * Normalizes and classifies an input media URL.
 */
export function classifyMediaUrl(rawInput: string): UrlClassification {
  const trimmed = rawInput.trim()
  if (!trimmed) {
    return {
      isValid: false,
      normalizedUrl: '',
      provider: 'generic',
      isPlaylist: false,
    }
  }

  // Prepend https:// if user omitted scheme completely (no scheme present)
  let parsedUrl: URL
  try {
    const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    const withScheme = hasScheme ? trimmed : `https://${trimmed}`
    parsedUrl = new URL(withScheme)
  } catch {
    return {
      isValid: false,
      normalizedUrl: trimmed,
      provider: 'generic',
      isPlaylist: false,
    }
  }

  // Strictly enforce http: or https: protocol
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return {
      isValid: false,
      normalizedUrl: trimmed,
      provider: 'generic',
      isPlaylist: false,
    }
  }

  const hostname = parsedUrl.hostname.toLowerCase()
  const isYouTube =
    hostname === 'youtube.com' ||
    hostname === 'www.youtube.com' ||
    hostname === 'm.youtube.com' ||
    hostname === 'music.youtube.com' ||
    hostname === 'youtu.be'

  if (isYouTube) {
    let videoId: string | undefined
    let playlistId: string | undefined

    if (hostname === 'youtu.be') {
      videoId = parsedUrl.pathname.slice(1).split('/')[0] || undefined
      playlistId = parsedUrl.searchParams.get('list') || undefined
    } else {
      videoId = parsedUrl.searchParams.get('v') || undefined
      playlistId = parsedUrl.searchParams.get('list') || undefined

      // Shorts support
      if (!videoId && parsedUrl.pathname.startsWith('/shorts/')) {
        videoId = parsedUrl.pathname.replace('/shorts/', '').split('/')[0]
      }
    }

    // Filter out common watch playlists that aren't user playlists (like RD... mixes)
    const isExplicitPlaylist = Boolean(
      playlistId && (parsedUrl.pathname.includes('/playlist') || !videoId),
    )

    // Build normalized URL stripping extraneous tracking params
    let normalized = parsedUrl.origin + parsedUrl.pathname
    const cleanParams = new URLSearchParams()
    if (videoId) cleanParams.set('v', videoId)
    if (playlistId) cleanParams.set('list', playlistId)
    if (cleanParams.toString()) {
      normalized += `?${cleanParams.toString()}`
    }

    return {
      isValid: true,
      normalizedUrl: normalized,
      provider: 'youtube',
      isPlaylist: isExplicitPlaylist || Boolean(playlistId && !videoId),
      videoId,
      playlistId,
    }
  }

  return {
    isValid: true,
    normalizedUrl: parsedUrl.href,
    provider: 'generic',
    isPlaylist: false,
  }
}
