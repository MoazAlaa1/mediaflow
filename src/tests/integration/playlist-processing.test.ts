import { describe, it, expect, beforeEach } from 'vitest'
import { useDownloadStore } from '@/state/download-store'
import type { PlaylistJob } from '@/domain/models/playlist-job'
import { DEFAULT_DOWNLOAD_OPTIONS } from '@/domain/models/download-options'
import { calculatePlaylistProgress } from '@/utils/progress-calculator'
import { services } from '@/services/service-container'

import { useSettingsStore } from '@/state/settings-store'

function createSamplePlaylist(id = 'pl-test-1'): PlaylistJob {
  return {
    id,
    playlistUrl: `https://example.com/series/${id}.json`,
    title: 'Media Architecture Masterclass',
    author: 'Academy',
    itemCount: 3,
    items: [
      {
        id: `${id}-item-1`,
        index: 1,
        title: '01 - Systems Fundamentals',
        author: 'Academy',
        durationSeconds: 120,
        thumbnailUrl: '',
        sourceUrl: `https://example.com/ep1.mp4`,
        status: 'queued',
        progress: {
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 1000,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Pending',
        },
        jobId: `job-${id}-1`,
        estimatedSizeBytes: 1000,
      },
      {
        id: `${id}-item-2`,
        index: 2,
        title: '02 - High Performance Pipelines',
        author: 'Academy',
        durationSeconds: 180,
        thumbnailUrl: '',
        sourceUrl: `https://example.com/ep2.mp4`,
        status: 'queued',
        progress: {
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 2000,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Pending',
        },
        jobId: `job-${id}-2`,
        estimatedSizeBytes: 2000,
      },
      {
        id: `${id}-item-3`,
        index: 3,
        title: '03 - Production Packaging',
        author: 'Academy',
        durationSeconds: 240,
        thumbnailUrl: '',
        sourceUrl: `https://example.com/ep3.mp4`,
        status: 'queued',
        progress: {
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 3000,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Pending',
        },
        jobId: `job-${id}-3`,
        estimatedSizeBytes: 3000,
      },
    ],
    status: 'queued',
    createdAt: new Date().toISOString(),
    options: DEFAULT_DOWNLOAD_OPTIONS,
  }
}

describe('Playlist Processing & Aggregate Metrics (Integration)', () => {
  beforeEach(async () => {
    useSettingsStore.setState({
      settings: {
        ...useSettingsStore.getState().settings,
        downloads: {
          ...useSettingsStore.getState().settings.downloads,
          autoStartDownloads: false,
        },
      },
    })
    await services.queueRepo.clearAll()
    useDownloadStore.setState({ jobs: [], playlists: [], isInitialized: false })
    await useDownloadStore.getState().initQueue()
  })


  it('enumerates items, creates separate jobs, and preserves ordering', async () => {
    const store = useDownloadStore.getState()
    const playlist = createSamplePlaylist()

    await store.addPlaylist(playlist)

    const state = useDownloadStore.getState()
    expect(state.playlists.length).toBe(1)
    expect(state.jobs.length).toBe(3)

    // Items ordering preserved
    expect(state.jobs[0].playlistIndex).toBe(1)
    expect(state.jobs[1].playlistIndex).toBe(2)
    expect(state.jobs[2].playlistIndex).toBe(3)
  })

  it('prevents duplicate scheduling of the same playlist or items', async () => {
    const store = useDownloadStore.getState()
    const playlist = createSamplePlaylist('pl-dup-check')

    await store.addPlaylist(playlist)
    expect(useDownloadStore.getState().playlists.length).toBe(1)
    expect(useDownloadStore.getState().jobs.length).toBe(3)

    // Attempting to add same playlist again
    await store.addPlaylist(playlist)
    expect(useDownloadStore.getState().playlists.length).toBe(1)
    expect(useDownloadStore.getState().jobs.length).toBe(3)
  })

  it('stops playlist preserving completed items while pausing pending/active ones', async () => {
    const store = useDownloadStore.getState()
    const playlist = createSamplePlaylist('pl-stop-test')
    await store.addPlaylist(playlist)

    // Mark item 1 as completed via event bridge
    services.eventBridge.emitJobStatusChange('job-pl-stop-test-1', 'completed', null, 'ep1.mp4')
    expect(useDownloadStore.getState().jobs.find((j) => j.id === 'job-pl-stop-test-1')?.status).toBe('completed')

    // Stop playlist
    await store.stopPlaylist('pl-stop-test')

    const jobs = useDownloadStore.getState().jobs
    const ep1 = jobs.find((j) => j.id === 'job-pl-stop-test-1')
    const ep2 = jobs.find((j) => j.id === 'job-pl-stop-test-2')
    const ep3 = jobs.find((j) => j.id === 'job-pl-stop-test-3')

    expect(ep1?.status).toBe('completed') // Preserved!
    expect(ep2?.status).toBe('paused') // Stopped!
    expect(ep3?.status).toBe('paused') // Stopped!
  })

  it('supports retrying only the failed items in a playlist', async () => {
    const store = useDownloadStore.getState()
    const playlist = createSamplePlaylist('pl-retry-test')
    await store.addPlaylist(playlist)

    // Simulate failure of item 2
    services.eventBridge.emitJobStatusChange('job-pl-retry-test-2', 'failed', {
      code: 'ERR_TIMEOUT',
      category: 'network',
      message: 'Connection timed out',
      retryable: true,
      timestamp: new Date().toISOString(),
    })

    expect(useDownloadStore.getState().jobs.find((j) => j.id === 'job-pl-retry-test-2')?.status).toBe('failed')

    // Retry failed items in playlist
    await store.retryFailedPlaylistItems('pl-retry-test')

    // Item 2 should be restarted / queued again
    const job2 = useDownloadStore.getState().jobs.find((j) => j.id === 'job-pl-retry-test-2')
    expect(job2?.status === 'queued' || job2?.status === 'downloading').toBe(true)
  })

  it('never reports 100% aggregate progress until all items are completed', () => {
    const sample = createSamplePlaylist().items

    // 2 out of 3 completed, 3rd item at 95%
    sample[0].status = 'completed'
    sample[0].progress = { percent: 100, downloadedBytes: 1000, totalBytes: 1000, speedBytesPerSec: 0, etaSeconds: 0, currentStage: 'Done' }

    sample[1].status = 'completed'
    sample[1].progress = { percent: 100, downloadedBytes: 2000, totalBytes: 2000, speedBytesPerSec: 0, etaSeconds: 0, currentStage: 'Done' }

    sample[2].status = 'downloading'
    // Total downloaded is 5990 out of 6000 (99.8%)
    sample[2].progress = { percent: 99, downloadedBytes: 2990, totalBytes: 3000, speedBytesPerSec: 100, etaSeconds: 1, currentStage: 'Finishing' }

    const metrics = calculatePlaylistProgress(sample)

    // Count is 2 / 3
    expect(metrics.completedItemsCount).toBe(2)
    expect(metrics.totalItemsCount).toBe(3)
    // Items percentage: 67%
    expect(metrics.itemsPercentage).toBe(67)
    // Weighted byte percentage must NOT be 100% because 1 item is still downloading!
    expect(metrics.weightedBytePercentage).toBeLessThan(100)
    expect(metrics.weightedBytePercentage).toBe(99)

    // Now complete the last item
    sample[2].status = 'completed'
    sample[2].progress.downloadedBytes = 3000
    sample[2].progress.percent = 100

    const finalMetrics = calculatePlaylistProgress(sample)
    expect(finalMetrics.itemsPercentage).toBe(100)
    expect(finalMetrics.weightedBytePercentage).toBe(100)
  })
})
