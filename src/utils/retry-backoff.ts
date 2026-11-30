export interface RetryBackoffOptions {
  baseBackoffMs?: number
  maxBackoffMs?: number
  backoffFactor?: number
  jitterRatio?: number // 0.0 to 1.0 (default 0.3 for 30% jitter)
}

/**
 * Calculates adaptive retry delay using exponential backoff with randomized jitter.
 * Prevents server thundering-herd issues when recovering from transient errors.
 */
export function calculateRetryDelay(
  attempt: number,
  options?: RetryBackoffOptions,
): number {
  const base = options?.baseBackoffMs ?? 500
  const max = options?.maxBackoffMs ?? 15000
  const factor = options?.backoffFactor ?? 2
  const jitterRatio = options?.jitterRatio ?? 0.3

  // Compute exponential backoff
  const exponential = Math.min(max, base * Math.pow(factor, Math.max(0, attempt)))

  // Apply randomized jitter
  const jitter = exponential * jitterRatio * Math.random()
  const delay = Math.round(exponential + jitter)

  return Math.min(max, delay)
}

/**
 * Pauses execution for a calculated retry delay with abort signal support.
 */
export async function waitRetryDelay(
  attempt: number,
  signal?: AbortSignal,
  options?: RetryBackoffOptions,
): Promise<number> {
  const delay = calculateRetryDelay(attempt, options)
  if (delay <= 0) return 0

  if (signal?.aborted) {
    throw new Error('Retry delay aborted')
  }

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => resolve(), delay)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new Error('Retry delay aborted'))
    }, { once: true })
  })

  return delay
}
