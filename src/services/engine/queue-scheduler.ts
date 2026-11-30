import type { DownloadJob } from '@/domain/models/download-job'

export interface SchedulerConfig {
  maxGlobalConcurrency: number
  providerConcurrencyLimits: Record<string, number>
}

export const DEFAULT_SCHEDULER_CONFIG: SchedulerConfig = {
  maxGlobalConcurrency: 3,
  providerConcurrencyLimits: {
    youtube: 3,
    generic: 4,
    mock: 4,
  },
}

/**
 * Fair scheduler ensuring large playlists never starve independent downloads,
 * while strictly enforcing global and per-provider concurrency limits.
 */
export class QueueScheduler {
  private config: SchedulerConfig

  constructor(config?: Partial<SchedulerConfig>) {
    this.config = {
      maxGlobalConcurrency: config?.maxGlobalConcurrency ?? DEFAULT_SCHEDULER_CONFIG.maxGlobalConcurrency,
      providerConcurrencyLimits: {
        ...DEFAULT_SCHEDULER_CONFIG.providerConcurrencyLimits,
        ...(config?.providerConcurrencyLimits || {}),
      },
    }
  }

  public updateConfig(config: Partial<SchedulerConfig>): void {
    if (config.maxGlobalConcurrency !== undefined) {
      this.config.maxGlobalConcurrency = Math.max(1, config.maxGlobalConcurrency)
    }
    if (config.providerConcurrencyLimits) {
      this.config.providerConcurrencyLimits = {
        ...this.config.providerConcurrencyLimits,
        ...config.providerConcurrencyLimits,
      }
    }
  }

  public getConfig(): SchedulerConfig {
    return { ...this.config }
  }

  /**
   * Evaluates all queued jobs and selects the next batch of jobs to start,
   * applying fair round-robin scheduling across playlists and standalone jobs.
   */
  public selectNextJobsToRun(
    allJobs: DownloadJob[],
    currentlyActiveJobIds: Set<string>,
  ): DownloadJob[] {
    const activeJobs = allJobs.filter(
      (j) => currentlyActiveJobIds.has(j.id) || j.status === 'downloading' || j.status === 'analyzing',
    )

    const globalLimit = this.config.maxGlobalConcurrency
    const availableGlobalSlots = globalLimit - activeJobs.length

    if (availableGlobalSlots <= 0) {
      return []
    }

    // Tally active jobs per provider
    const providerCounts = new Map<string, number>()
    for (const job of activeJobs) {
      const provider = job.metadata.provider || 'generic'
      providerCounts.set(provider, (providerCounts.get(provider) || 0) + 1)
    }

    const queuedJobs = allJobs.filter((j) => j.status === 'queued')
    if (queuedJobs.length === 0) {
      return []
    }

    // Partition queued jobs into fair buckets:
    // Bucket 1: Standalone jobs (no playlistId)
    // Bucket 2..N: One bucket per distinct playlistId
    const standaloneQueue: DownloadJob[] = []
    const playlistQueues = new Map<string, DownloadJob[]>()

    for (const job of queuedJobs) {
      if (job.playlistId) {
        if (!playlistQueues.has(job.playlistId)) {
          playlistQueues.set(job.playlistId, [])
        }
        playlistQueues.get(job.playlistId)!.push(job)
      } else {
        standaloneQueue.push(job)
      }
    }

    // Build round-robin sources: standalone first, then playlists
    const sources: DownloadJob[][] = []
    if (standaloneQueue.length > 0) {
      sources.push(standaloneQueue)
    }
    for (const queue of playlistQueues.values()) {
      if (queue.length > 0) {
        sources.push(queue)
      }
    }

    const selectedJobs: DownloadJob[] = []
    let slotsRemaining = availableGlobalSlots

    while (slotsRemaining > 0) {
      let scheduledAnyInPass = false

      for (const queue of sources) {
        if (slotsRemaining <= 0) break
        if (queue.length === 0) continue

        // Peek at next candidate
        const candidateIndex = queue.findIndex((job) => {
          const provider = job.metadata.provider || 'generic'
          const currentCount = providerCounts.get(provider) || 0
          const providerLimit = this.config.providerConcurrencyLimits[provider] ?? 3
          return currentCount < providerLimit
        })

        if (candidateIndex >= 0) {
          const [jobToSchedule] = queue.splice(candidateIndex, 1)
          const provider = jobToSchedule.metadata.provider || 'generic'

          // Increment provider count
          providerCounts.set(provider, (providerCounts.get(provider) || 0) + 1)
          selectedJobs.push(jobToSchedule)
          slotsRemaining--
          scheduledAnyInPass = true
        }
      }

      // If no queue could schedule any job in this pass due to provider constraints, terminate loop
      if (!scheduledAnyInPass) {
        break
      }
    }

    return selectedJobs
  }
}
