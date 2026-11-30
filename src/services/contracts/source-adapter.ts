import type { VideoMetadata } from '@/domain/models/download-job'
import type { PlaylistItem } from '@/domain/models/playlist-job'
import type { ProviderCapabilities, DownloadPermissionResult } from '@/domain/models/provider-capabilities'
import type { DownloadJob } from '@/domain/models/download-job'

export interface PlaylistAnalysisResult {
  id: string
  title: string
  author: string
  playlistUrl: string
  itemCount: number
  items: PlaylistItem[]
  isPlaylist: true
}

export type AnalysisResult = VideoMetadata | PlaylistAnalysisResult

export function isPlaylistAnalysisResult(result: AnalysisResult): result is PlaylistAnalysisResult {
  return 'isPlaylist' in result && result.isPlaylist === true && 'items' in result
}

export interface SourceAdapter {
  readonly name: string
  readonly id: string
  readonly isMock: boolean
  readonly capabilities: ProviderCapabilities
  canHandle(url: string): boolean
  analyze(url: string, signal?: AbortSignal): Promise<AnalysisResult>
  validateDownloadPermission?(job: DownloadJob): DownloadPermissionResult
}

