import type { MediaFormatOption, VideoMetadata } from '@/domain/models/download-job'
import type { PlaylistItem } from '@/domain/models/playlist-job'
import type { AnalysisResult, PlaylistAnalysisResult, SourceAdapter } from '../contracts/source-adapter'
import type { ProviderCapabilities } from '@/domain/models/provider-capabilities'
import { classifyMediaUrl } from '@/utils/url-validator'

const STANDARD_FORMATS: MediaFormatOption[] = [
  {
    format: 'mp4',
    quality: '2160p',
    resolution: '3840x2160 (4K)',
    fps: 60,
    bitrateKbps: 18000,
    estimatedSizeBytes: 840 * 1024 * 1024,
    hasAudio: true,
    hasVideo: true,
    container: 'mp4',
  },
  {
    format: 'mp4',
    quality: '1080p',
    resolution: '1920x1080 (FHD)',
    fps: 60,
    bitrateKbps: 6000,
    estimatedSizeBytes: 280 * 1024 * 1024,
    hasAudio: true,
    hasVideo: true,
    container: 'mp4',
  },
  {
    format: 'mp4',
    quality: '720p',
    resolution: '1280x720 (HD)',
    fps: 30,
    bitrateKbps: 3000,
    estimatedSizeBytes: 140 * 1024 * 1024,
    hasAudio: true,
    hasVideo: true,
    container: 'mp4',
  },
  {
    format: 'webm',
    quality: '1080p',
    resolution: '1920x1080',
    fps: 60,
    bitrateKbps: 5500,
    estimatedSizeBytes: 260 * 1024 * 1024,
    hasAudio: true,
    hasVideo: true,
    container: 'webm',
  },
  {
    format: 'mp3',
    quality: '320kbps',
    bitrateKbps: 320,
    estimatedSizeBytes: 16 * 1024 * 1024,
    hasAudio: true,
    hasVideo: false,
    container: 'mp3',
  },
  {
    format: 'opus',
    quality: '128kbps',
    bitrateKbps: 128,
    estimatedSizeBytes: 7 * 1024 * 1024,
    hasAudio: true,
    hasVideo: false,
    container: 'opus',
  },
]

export class MockSourceAdapter implements SourceAdapter {
  public readonly name = 'Sample Media Source (Mock Engine)'
  public readonly id = 'mock-source-adapter'
  public readonly isMock = true
  public readonly capabilities: ProviderCapabilities = {
    canAnalyze: true,
    canDownload: true,
    canPauseResume: true,
    supportsPlaylists: true,
    requiresAuth: false,
    supportedSchemes: ['http:', 'https:'],
    supportedMediaTypes: ['any'],
    complianceNotice: 'Mock demonstration adapter for development preview and testing.',
  }

  public canHandle(url: string): boolean {
    const classification = classifyMediaUrl(url)
    return classification.isValid
  }

  public async analyze(url: string): Promise<AnalysisResult> {
    // Simulate network analysis latency (300-700ms)
    await new Promise((resolve) => setTimeout(resolve, 500))

    const classification = classifyMediaUrl(url)

    if (classification.isPlaylist) {
      return this.generateMockPlaylist(url, classification.playlistId)
    }

    return this.generateMockVideo(url, classification.videoId)
  }

  private generateMockVideo(url: string, videoId = 'dQw4w9WgXcQ'): VideoMetadata {
    return {
      id: videoId || `mock-${Date.now().toString(36)}`,
      title: `[DEMO MOCK] High Definition Architectural Walkthrough (${videoId})`,
      author: 'Studio Demo Media',
      durationSeconds: 385, // 6m 25s
      thumbnailUrl: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=640&q=80',
      sourceUrl: url,
      provider: 'mock',
      isPlaylist: false,
      availableFormats: STANDARD_FORMATS,
      description:
        'This is clearly labeled mock demonstration metadata. No real video is extracted in Phase 1 client preview mode.',
      viewCount: 1420500,
      uploadDate: '2026-03-15',
    }
  }

  private generateMockPlaylist(url: string, playlistId = 'PLmock123'): PlaylistAnalysisResult {
    const sampleItems: PlaylistItem[] = [
      {
        id: `mock-pl-item-1`,
        index: 1,
        title: '[DEMO MOCK] 01 - System Architecture & Fundamentals',
        author: 'Media Dev Academy',
        durationSeconds: 540,
        thumbnailUrl: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=480&q=80',
        sourceUrl: `${url}&index=1`,
        status: 'queued',
        progress: {
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 180 * 1024 * 1024,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Pending in queue',
        },
        jobId: `job-pl-1`,
        estimatedSizeBytes: 180 * 1024 * 1024,
      },
      {
        id: `mock-pl-item-2`,
        index: 2,
        title: '[DEMO MOCK] 02 - Cross-Platform UI Performance',
        author: 'Media Dev Academy',
        durationSeconds: 720,
        thumbnailUrl: 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=480&q=80',
        sourceUrl: `${url}&index=2`,
        status: 'queued',
        progress: {
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 240 * 1024 * 1024,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Pending in queue',
        },
        jobId: `job-pl-2`,
        estimatedSizeBytes: 240 * 1024 * 1024,
      },
      {
        id: `mock-pl-item-3`,
        index: 3,
        title: '[DEMO MOCK] 03 - Concurrency and Download Engines',
        author: 'Media Dev Academy',
        durationSeconds: 410,
        thumbnailUrl: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=480&q=80',
        sourceUrl: `${url}&index=3`,
        status: 'queued',
        progress: {
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 130 * 1024 * 1024,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Pending in queue',
        },
        jobId: `job-pl-3`,
        estimatedSizeBytes: 130 * 1024 * 1024,
      },
      {
        id: `mock-pl-item-4`,
        index: 4,
        title: '[DEMO MOCK] 04 - Audio Stream Demuxing and Remuxing',
        author: 'Media Dev Academy',
        durationSeconds: 315,
        thumbnailUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=480&q=80',
        sourceUrl: `${url}&index=4`,
        status: 'queued',
        progress: {
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 95 * 1024 * 1024,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Pending in queue',
        },
        jobId: `job-pl-4`,
        estimatedSizeBytes: 95 * 1024 * 1024,
      },
      {
        id: `mock-pl-item-5`,
        index: 5,
        title: '[DEMO MOCK] 05 - Production Packaging & Native Tauri Shell',
        author: 'Media Dev Academy',
        durationSeconds: 610,
        thumbnailUrl: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=480&q=80',
        sourceUrl: `${url}&index=5`,
        status: 'queued',
        progress: {
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 195 * 1024 * 1024,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Pending in queue',
        },
        jobId: `job-pl-5`,
        estimatedSizeBytes: 195 * 1024 * 1024,
      },
    ]

    return {
      id: playlistId || `pl-${Date.now().toString(36)}`,
      title: `[DEMO MOCK] Complete Media Processing Masterclass Series`,
      author: 'Media Dev Academy',
      playlistUrl: url,
      itemCount: sampleItems.length,
      items: sampleItems,
      isPlaylist: true,
    }
  }
}
