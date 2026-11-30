export type MediaFormat = 'mp4' | 'mkv' | 'webm' | 'mp3' | 'm4a' | 'flac' | 'opus'

export type QualityPreset =
  | 'best'
  | '2160p'
  | '1440p'
  | '1080p'
  | '720p'
  | '480p'
  | '360p'
  | '320kbps'
  | '256kbps'
  | '128kbps'

export type MediaType = 'video' | 'audio'

export type CollisionPolicy = 'rename' | 'overwrite' | 'skip'

export type SubtitlePreference = 'none' | 'embed' | 'srt'

export interface DownloadOptions {
  format: MediaFormat
  quality: QualityPreset
  mediaType: MediaType
  outputFolder: string
  filenameTemplate: string
  collisionBehavior: CollisionPolicy
  embedSubtitles: boolean
  subtitlesLanguage?: string
  embedMetadata: boolean
  audioOnly: boolean
  extractAudioBitrate?: number
  perJobConnections?: number
  bandwidthCapKbps?: number
  skipPolicyRestriction?: boolean
}

export const DEFAULT_DOWNLOAD_OPTIONS: DownloadOptions = {
  format: 'mp4',
  quality: '1080p',
  mediaType: 'video',
  outputFolder: 'Downloads/Media',
  filenameTemplate: '{title} [{id}] [{quality}].{ext}',
  collisionBehavior: 'rename',
  embedSubtitles: false,
  subtitlesLanguage: 'en',
  embedMetadata: true,
  audioOnly: false,
  perJobConnections: 1,
  bandwidthCapKbps: 0,
}
