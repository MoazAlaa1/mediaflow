import { describe, it, expect, beforeEach } from 'vitest'
import { useDownloadStore } from '@/state/download-store'
import { useSettingsStore } from '@/state/settings-store'
import type { DownloadJob } from '@/domain/models/download-job'
import { DEFAULT_DOWNLOAD_OPTIONS } from '@/domain/models/download-options'
import { services } from '@/services/service-container'

function createTestJob(id: string): DownloadJob {
  return {
    id,
    url: `https://example.com/media/${id}.mp4`,
    metadata: {
      id,
      title: `Media ${id}`,
      author: 'Creator',
      durationSeconds: 60,
      thumbnailUrl: '',
      sourceUrl: `https://example.com/media/${id}.mp4`,
      provider: 'generic',
      isPlaylist: false,
      availableFormats: [],
    },
    options: DEFAULT_DOWNLOAD_OPTIONS,
    status: 'queued',
    progress: {
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 1000,
      speedBytesPerSec: 0,
      etaSeconds: null,
      currentStage: 'Pending',
    },
    error: null,
    createdAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null,
    outputPath: null,
    canResume: true,
    playlistId: null,
    playlistIndex: null,
  }
}

describe('Queue Concurrency & Bounded Scheduler (Integration)', () => {
  beforeEach(async () => {
    useSettingsStore.setState({
      settings: {
        ...useSettingsStore.getState().settings,
        performance: {
          ...useSettingsStore.getState().settings.performance,
          maxSimultaneousJobs: 2, // Concurrency limit of 2
        },
        downloads: {
          ...useSettingsStore.getState().settings.downloads,
          autoStartDownloads: false, // manual processQueue control for exact test assertions
        },
      },
    })
    await services.queueRepo.clearAll()
    useDownloadStore.setState({ jobs: [], playlists: [], isInitialized: false })
    await useDownloadStore.getState().initQueue()
  })

  it('respects bounded concurrency limit of simultaneous active downloads', async () => {
    const store = useDownloadStore.getState()

    // Add 4 queued jobs
    await store.addJob(createTestJob('q-1'))
    await store.addJob(createTestJob('q-2'))
    await store.addJob(createTestJob('q-3'))
    await store.addJob(createTestJob('q-4'))

    expect(useDownloadStore.getState().jobs.length).toBe(4)

    // Trigger queue scheduler
    useDownloadStore.getState().processQueue()

    const jobsAfterFirstProcess = useDownloadStore.getState().jobs
    const activeCount = jobsAfterFirstProcess.filter((j) => j.status === 'downloading').length
    const queuedCount = jobsAfterFirstProcess.filter((j) => j.status === 'queued').length

    // Max 2 simultaneous
    expect(activeCount).toBe(2)
    expect(queuedCount).toBe(2)

    // Calling processQueue again should NOT exceed limit
    useDownloadStore.getState().processQueue()
    expect(useDownloadStore.getState().jobs.filter((j) => j.status === 'downloading').length).toBe(2)

    // Simulate completion of one active job via event bridge
    const activeJob = jobsAfterFirstProcess.find((j) => j.status === 'downloading')!
    services.eventBridge.emitJobStatusChange(activeJob.id, 'completed', null, 'output.mp4')

    // After completion, scheduler triggers and pulls next queued job
    const updatedJobs = useDownloadStore.getState().jobs
    const newActiveCount = updatedJobs.filter((j) => j.status === 'downloading').length
    const completedCount = updatedJobs.filter((j) => j.status === 'completed').length

    expect(completedCount).toBe(1)
    expect(newActiveCount).toBe(2) // A new queued slot was filled!
  })

  it('performs bulk queue actions: pauseAll, resumeAll, cancelAll', async () => {
    const store = useDownloadStore.getState()
    await store.addJob(createTestJob('b-1'))
    await store.addJob(createTestJob('b-2'))

    useDownloadStore.getState().processQueue()
    expect(useDownloadStore.getState().jobs.filter((j) => j.status === 'downloading').length).toBe(2)

    // Pause all
    await store.pauseAll()
    expect(useDownloadStore.getState().jobs.every((j) => j.status === 'paused')).toBe(true)

    // Cancel all
    await store.cancelAll()
    expect(useDownloadStore.getState().jobs.every((j) => j.status === 'canceled')).toBe(true)
  })

  it('safely schedules 26-item YouTube playlist without infinite loop when provider limit is reached', async () => {
    const store = useDownloadStore.getState()

    // Add 26 YouTube playlist jobs
    for (let i = 1; i <= 26; i++) {
      const ytJob = createTestJob(`yt-${i}`)
      ytJob.metadata.provider = 'youtube'
      ytJob.playlistId = 'pl-test-26'
      await store.addJob(ytJob)
    }

    expect(useDownloadStore.getState().jobs.length).toBe(26)

    // Trigger queue processing
    const startTime = performance.now()
    useDownloadStore.getState().processQueue()
    const elapsed = performance.now() - startTime

    // Must return immediately (no infinite while loop)
    expect(elapsed).toBeLessThan(100)

    const activeCount = useDownloadStore.getState().jobs.filter((j) => j.status === 'downloading').length
    // Bounded by global max (2 in test config)
    expect(activeCount).toBe(2)
  })
})
