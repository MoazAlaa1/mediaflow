/**
 * Token bucket bandwidth limiter for streaming downloads.
 * Provides bounded rate limiting across active transfers without busy-waiting.
 */
export class BandwidthLimiter {
  private capKbps: number = 0 // 0 = unlimited
  private tokens: number = 0
  private lastRefill: number = Date.now()
  private maxBurstBytes: number = 64 * 1024 // 64KB burst capacity

  constructor(capKbps = 0) {
    this.setCapKbps(capKbps)
  }

  public setCapKbps(capKbps: number): void {
    this.capKbps = Math.max(0, capKbps)
    this.tokens = this.maxBurstBytes
    this.lastRefill = Date.now()
  }

  public getCapKbps(): number {
    return this.capKbps
  }

  /**
   * Refills token bucket based on elapsed time.
   */
  private refill(): void {
    if (this.capKbps <= 0) return

    const now = Date.now()
    const elapsedSec = (now - this.lastRefill) / 1000
    this.lastRefill = now

    const bytesPerSec = (this.capKbps * 1024) / 8 // 1 KB = 1024 bits / 8 for bytes
    const newTokens = elapsedSec * bytesPerSec
    this.tokens = Math.min(this.maxBurstBytes, this.tokens + newTokens)
  }

  /**
   * Consumes tokens for a chunk of bytes. If not enough tokens are available,
   * delays execution until tokens replenish.
   */
  public async throttle(byteCount: number, signal?: AbortSignal): Promise<void> {
    if (this.capKbps <= 0 || byteCount <= 0) {
      return
    }

    if (signal?.aborted) {
      throw new Error('Throttling aborted')
    }

    this.refill()

    if (this.tokens >= byteCount) {
      this.tokens -= byteCount
      return
    }

    // Need to wait for tokens
    const deficit = byteCount - this.tokens
    const bytesPerSec = (this.capKbps * 1024) / 8
    const waitMs = Math.ceil((deficit / bytesPerSec) * 1000)

    if (waitMs > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          if (signal?.aborted) {
            reject(new Error('Throttling aborted'))
          } else {
            this.tokens = 0
            this.lastRefill = Date.now()
            resolve()
          }
        }, Math.min(waitMs, 2000)) // Cap single wait chunk to avoid hanging

        signal?.addEventListener('abort', () => {
          clearTimeout(timer)
          reject(new Error('Throttling aborted'))
        }, { once: true })
      })
    }
  }
}
