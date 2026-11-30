import { describe, it, expect } from 'vitest'
import {
  canTransition,
  validateTransition,
  isTerminalState,
  isRetryableState,
} from '@/services/engine/state-machine'
import { DownloadDomainError } from '@/domain/models/errors'

describe('JobStateMachine', () => {
  it('allows valid state transitions', () => {
    // queued -> downloading
    expect(canTransition('queued', 'downloading')).toBe(true)
    // downloading -> paused
    expect(canTransition('downloading', 'paused')).toBe(true)
    // paused -> downloading
    expect(canTransition('paused', 'downloading')).toBe(true)
    // downloading -> completed
    expect(canTransition('downloading', 'completed')).toBe(true)
    // downloading -> failed
    expect(canTransition('downloading', 'failed')).toBe(true)
    // failed -> queued (retry)
    expect(canTransition('failed', 'queued')).toBe(true)
    // queued -> canceled
    expect(canTransition('queued', 'canceled')).toBe(true)
    // canceled -> queued (retry)
    expect(canTransition('canceled', 'queued')).toBe(true)
    // same state is idempotent
    expect(canTransition('downloading', 'downloading')).toBe(true)
  })

  it('rejects invalid state transitions', () => {
    // completed is terminal, cannot transition to anything
    expect(canTransition('completed', 'downloading')).toBe(false)
    expect(canTransition('completed', 'queued')).toBe(false)
    expect(canTransition('completed', 'failed')).toBe(false)

    // paused cannot jump directly to completed without downloading
    expect(canTransition('paused', 'completed')).toBe(false)

    // queued cannot jump directly to completed
    expect(canTransition('queued', 'completed')).toBe(false)
  })

  it('throws DownloadDomainError on illegal transition validation', () => {
    expect(() => validateTransition('job-1', 'completed', 'downloading')).toThrow(
      DownloadDomainError,
    )

    try {
      validateTransition('job-2', 'paused', 'completed')
    } catch (err) {
      expect(err).toBeInstanceOf(DownloadDomainError)
      const domainErr = err as DownloadDomainError
      expect(domainErr.structuredError.code).toBe('ERR_ILLEGAL_STATE_TRANSITION')
      expect(domainErr.structuredError.category).toBe('process')
    }
  })

  it('correctly identifies terminal and retryable states', () => {
    expect(isTerminalState('completed')).toBe(true)
    expect(isTerminalState('downloading')).toBe(false)
    expect(isTerminalState('failed')).toBe(false)

    expect(isRetryableState('failed')).toBe(true)
    expect(isRetryableState('canceled')).toBe(true)
    expect(isRetryableState('completed')).toBe(false)
    expect(isRetryableState('downloading')).toBe(false)
  })
})
