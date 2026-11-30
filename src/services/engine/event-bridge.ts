import type {
  DownloadEvent,
  JobProgressEvent,
  JobStatusChangeEvent,
  PlaylistProgressEvent,
  DiagnosticLogEvent,
} from '@/domain/models/download-events'
import type { DownloadProgress, DownloadStatus } from '@/domain/models/download-job'
import type { StructuredError } from '@/domain/models/errors'
import type { PlaylistProgress } from '@/domain/models/playlist-job'

export type EventBridgeListener = (event: DownloadEvent) => void

export class DownloadEventBridge {
  private seqCounters = new Map<string, number>()
  private listeners = new Set<EventBridgeListener>()
  private recentLogs: DiagnosticLogEvent[] = []
  private readonly maxLogs = 150

  public getNextSeq(key: string): number {
    const next = (this.seqCounters.get(key) || 0) + 1
    this.seqCounters.set(key, next)
    return next
  }

  public emitJobProgress(jobId: string, progress: DownloadProgress): JobProgressEvent {
    const event: JobProgressEvent = {
      id: this.generateEventId('prog'),
      seq: this.getNextSeq(`job_${jobId}`),
      timestamp: new Date().toISOString(),
      type: 'job_progress',
      jobId,
      progress,
    }
    this.broadcast(event)
    return event
  }

  public emitJobStatusChange(
    jobId: string,
    status: DownloadStatus,
    error?: StructuredError | null,
    outputPath?: string | null,
  ): JobStatusChangeEvent {
    const event: JobStatusChangeEvent = {
      id: this.generateEventId('stat'),
      seq: this.getNextSeq(`job_${jobId}`),
      timestamp: new Date().toISOString(),
      type: 'job_status_change',
      jobId,
      status,
      error: error || null,
      outputPath: outputPath || null,
    }
    this.broadcast(event)
    return event
  }

  public emitPlaylistProgress(playlistId: string, progress: PlaylistProgress): PlaylistProgressEvent {
    const event: PlaylistProgressEvent = {
      id: this.generateEventId('pl'),
      seq: this.getNextSeq(`pl_${playlistId}`),
      timestamp: new Date().toISOString(),
      type: 'playlist_progress',
      playlistId,
      progress,
    }
    this.broadcast(event)
    return event
  }

  public log(
    level: 'info' | 'warn' | 'error' | 'debug',
    context: string,
    message: string,
    details?: Record<string, unknown>,
  ): DiagnosticLogEvent {
    const event: DiagnosticLogEvent = {
      id: this.generateEventId('log'),
      seq: this.getNextSeq('diag_logs'),
      timestamp: new Date().toISOString(),
      type: 'diagnostic_log',
      level,
      context,
      message,
      details,
    }

    this.recentLogs.push(event)
    if (this.recentLogs.length > this.maxLogs) {
      this.recentLogs.shift()
    }

    this.broadcast(event)
    return event
  }

  public subscribe(listener: EventBridgeListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  public onJobProgress(handler: (event: JobProgressEvent) => void): () => void {
    return this.subscribe((event) => {
      if (event.type === 'job_progress') handler(event)
    })
  }

  public onJobStatusChange(handler: (event: JobStatusChangeEvent) => void): () => void {
    return this.subscribe((event) => {
      if (event.type === 'job_status_change') handler(event)
    })
  }

  public onPlaylistProgress(handler: (event: PlaylistProgressEvent) => void): () => void {
    return this.subscribe((event) => {
      if (event.type === 'playlist_progress') handler(event)
    })
  }

  public onDiagnosticLog(handler: (event: DiagnosticLogEvent) => void): () => void {
    return this.subscribe((event) => {
      if (event.type === 'diagnostic_log') handler(event)
    })
  }


  public getRecentLogs(): readonly DiagnosticLogEvent[] {
    return this.recentLogs
  }

  public clearLogs(): void {
    this.recentLogs = []
  }

  public resetSequence(key?: string): void {
    if (key) {
      this.seqCounters.delete(key)
    } else {
      this.seqCounters.clear()
    }
  }

  private broadcast(event: DownloadEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch (err) {
        console.error('Unhandled error in event bridge listener:', err)
      }
    }
  }

  private generateEventId(prefix: string): string {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  }
}
