import type { MediaFormat, MediaType, QualityPreset } from './download-job'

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
}
