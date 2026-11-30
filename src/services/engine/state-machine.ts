import type { DownloadStatus } from '@/domain/models/download-job'
import { DownloadDomainError } from '@/domain/models/errors'

export const VALID_TRANSITIONS: Record<DownloadStatus, readonly DownloadStatus[]> = {
  queued: ['analyzing', 'downloading', 'canceled'],
  analyzing: ['downloading', 'failed', 'canceled'],
  downloading: ['paused', 'completed', 'failed', 'canceled'],
  paused: ['downloading', 'canceled', 'failed'],
  completed: [], // Terminal state
  failed: ['queued', 'canceled'], // Retryable back to queued
  canceled: ['queued'], // Retryable back to queued
}

export function canTransition(current: DownloadStatus, next: DownloadStatus): boolean {
  if (current === next) return true
  const allowed = VALID_TRANSITIONS[current]
  return allowed ? allowed.includes(next) : false
}

export function validateTransition(jobId: string, current: DownloadStatus, next: DownloadStatus): void {
  if (!canTransition(current, next)) {
    throw new DownloadDomainError(
      `Illegal job state transition for job ${jobId}: cannot transition from "${current}" to "${next}"`,
      'process',
      'ERR_ILLEGAL_STATE_TRANSITION',
      false,
      `Allowed transitions from ${current}: [${(VALID_TRANSITIONS[current] || []).join(', ')}]`,
    )
  }
}

export function isTerminalState(status: DownloadStatus): boolean {
  return status === 'completed'
}

export function isRetryableState(status: DownloadStatus): boolean {
  return status === 'failed' || status === 'canceled'
}
