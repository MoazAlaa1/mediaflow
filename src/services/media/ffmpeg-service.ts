export interface FFmpegStatus {
  isAvailable: boolean
  version: string | null
  supportedContainers: string[]
  supportedAudioCodecs: string[]
  canTranscode: boolean
  canRemux: boolean
  detectionMethod: 'tauri' | 'system' | 'simulated' | 'not_found'
}

export class FFmpegService {
  private status: FFmpegStatus = {
    isAvailable: false,
    version: null,
    supportedContainers: ['mp4', 'mkv', 'webm'],
    supportedAudioCodecs: ['mp3', 'aac', 'flac', 'opus'],
    canTranscode: false,
    canRemux: false,
    detectionMethod: 'not_found',
  }

  private checked = false

  public async detect(): Promise<FFmpegStatus> {
    if (this.checked) {
      return this.status
    }
    this.checked = true

    // 1. Try Node.js child_process if available (e.g., in Vitest or Node environment)
    if (typeof process !== 'undefined' && process.versions?.node) {
      try {
        const { execSync } = await import('node:child_process')
        const output = execSync('ffmpeg -version', {
          encoding: 'utf8',
          timeout: 2500,
          stdio: ['pipe', 'pipe', 'ignore'],
        })

        const versionMatch = /ffmpeg version ([^\s]+)/i.exec(output)
        const versionStr = versionMatch ? versionMatch[1] : 'detected'

        this.status = {
          isAvailable: true,
          version: versionStr,
          supportedContainers: ['mp4', 'mkv', 'webm', 'mov', 'avi'],
          supportedAudioCodecs: ['mp3', 'aac', 'flac', 'opus', 'wav'],
          canTranscode: true,
          canRemux: true,
          detectionMethod: 'system',
        }
        return this.status
      } catch {
        // System ffmpeg not available via child_process
      }
    }

    // 2. Try Tauri shell plugin if in Tauri environment
    if (typeof window !== 'undefined' && (window as any).__TAURI_INTERNALS__) {
      try {
        const { Command } = await import('@tauri-apps/plugin-shell')
        const cmd = Command.create('ffmpeg', ['-version'])
        const output = await cmd.execute()
        if (output.code === 0) {
          const versionMatch = /ffmpeg version ([^\s]+)/i.exec(output.stdout)
          this.status = {
            isAvailable: true,
            version: versionMatch ? versionMatch[1] : 'tauri-sidecar',
            supportedContainers: ['mp4', 'mkv', 'webm'],
            supportedAudioCodecs: ['mp3', 'aac', 'flac', 'opus'],
            canTranscode: true,
            canRemux: true,
            detectionMethod: 'tauri',
          }
          return this.status
        }
      } catch {
        // Tauri shell command failed or not configured
      }
    }

    // FFmpeg not found
    this.status = {
      isAvailable: false,
      version: null,
      supportedContainers: ['mp4', 'mkv', 'webm'],
      supportedAudioCodecs: [],
      canTranscode: false,
      canRemux: false,
      detectionMethod: 'not_found',
    }
    return this.status
  }

  public getStatus(): FFmpegStatus {
    return { ...this.status }
  }

  /**
   * Validates whether a requested format conversion is feasible with current tooling.
   * Ensures that a video file is NEVER silently mislabeled as audio or another format without conversion.
   */
  public validateFormatCompatibility(
    sourceFormat: string,
    targetFormat: string,
    audioOnlyRequested: boolean,
  ): { compatible: boolean; requiresFFmpeg: boolean; reason?: string } {
    const sExt = sourceFormat.toLowerCase().replace(/^\./, '')
    const tExt = targetFormat.toLowerCase().replace(/^\./, '')

    // Direct match - no conversion needed
    if (sExt === tExt && !audioOnlyRequested) {
      return { compatible: true, requiresFFmpeg: false }
    }

    const isAudioTarget = ['mp3', 'm4a', 'flac', 'opus', 'wav', 'aac'].includes(tExt)
    const isVideoSource = ['mp4', 'mkv', 'webm', 'mov', 'avi'].includes(sExt)

    if (isVideoSource && (audioOnlyRequested || isAudioTarget)) {
      if (!this.status.isAvailable) {
        return {
          compatible: false,
          requiresFFmpeg: true,
          reason: `Extracting ${tExt.toUpperCase()} audio from ${sExt.toUpperCase()} video requires FFmpeg, which is not detected on your system. The original file cannot be silently renamed without transcoding.`,
        }
      }
      return { compatible: true, requiresFFmpeg: true }
    }

    if (sExt !== tExt) {
      if (!this.status.isAvailable) {
        return {
          compatible: false,
          requiresFFmpeg: true,
          reason: `Converting container from .${sExt} to .${tExt} requires FFmpeg. Without FFmpeg, files will be saved in their native source container (.${sExt}).`,
        }
      }
      return { compatible: true, requiresFFmpeg: true }
    }

    return { compatible: true, requiresFFmpeg: false }
  }
}

export const ffmpegService = new FFmpegService()
