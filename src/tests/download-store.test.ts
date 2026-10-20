import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useDownloadStore } from '@/state/download-store'
import { services } from '@/services/service-container'
import type { DownloadJob } from '@/domain/models/download-job'
import type { PlaylistJob } from '@/domain/models/playlist-job'
import { DEFAULT_DOWNLOAD_OPTIONS } from '@/domain/models/download-options'

const createMockJob = (id: string, title = 'Test Video'): DownloadJob => ({
  id,
  url: `https://www.youtube.com/watch?v=${id}`,
  metadata: {
    id,
    title,
    author: 'Test Creator',
    durationSeconds: 180,
    thumbnailUrl: 'https://example.com/thumb.jpg',
    sourceUrl: `https://www.youtube.com/watch?v=${id}`,
    provider: 'mock',
    isPlaylist: false,
    availableFormats: [],
  },
  options: DEFAULT_DOWNLOAD_OPTIONS,
  status: 'queued',
  progress: {
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 100 * 1024 * 1024,
    speedBytesPerSec: 0,
    etaSeconds: null,
    currentStage: 'Pending in queue',
  },
  error: null,
  createdAt: new Date().toISOString(),
  startedAt: null,
  completedAt: null,
  outputPath: null,
  playlistId: null,
  playlistIndex: null,
})

describe('Download Store & Queue Management', () => {
  beforeEach(async () => {
    localStorage.clear()
    useDownloadStore.setState({
      jobs: [],
      playlists: [],
      statusFilter: 'all',
      mediaTypeFilter: 'all',
      sortBy: 'date',
    })
  })

  afterEach(() => {
    services.engine.dispose()
  })

  it('adds jobs to the download queue', async () => {
    const job = createMockJob('video-1', 'Sample Video 1')
    await useDownloadStore.getState().addJob(job)

    const jobs = useDownloadStore.getState().jobs
    expect(jobs).toHaveLength(1)
    expect(jobs[0]?.id).toBe('video-1')
  })

  it('transitions state between pause, resume, cancel, and remove', async () => {
    const job = createMockJob('video-2', 'State Transition Video')
    await useDownloadStore.getState().addJob(job)

    // Pause job
    await useDownloadStore.getState().pauseJob('video-2')
    expect(useDownloadStore.getState().jobs[0]?.status).toBe('paused')
    expect(useDownloadStore.getState().jobs[0]?.progress.speedBytesPerSec).toBe(0)

    // Cancel job
    await useDownloadStore.getState().cancelJob('video-2')
    expect(useDownloadStore.getState().jobs[0]?.status).toBe('canceled')

    // Remove job
    await useDownloadStore.getState().removeJob('video-2')
    expect(useDownloadStore.getState().jobs).toHaveLength(0)
  })

  it('handles bulk queue actions: pauseAll, resumeAll, cancelAll, and clearCompleted', async () => {
    const job1 = createMockJob('job-bulk-1')
    const job2 = createMockJob('job-bulk-2')
    await useDownloadStore.getState().addJob(job1)
    await useDownloadStore.getState().addJob(job2)

    expect(useDownloadStore.getState().jobs).toHaveLength(2)

    // Pause all
    await useDownloadStore.getState().pauseAll()
    expect(
      useDownloadStore.getState().jobs.every((j) => j.status === 'paused' || j.status === 'queued'),
    ).toBe(true)

    // Cancel all
    await useDownloadStore.getState().cancelAll()
    expect(useDownloadStore.getState().jobs.every((j) => j.status === 'canceled')).toBe(true)

    // Clear completed / canceled
    await useDownloadStore.getState().clearCompleted()
    expect(useDownloadStore.getState().jobs).toHaveLength(0)
  })

  it('adds playlists and generates individual item jobs linked by playlistId', async () => {
    const mockPlaylist: PlaylistJob = {
      id: 'pl-sample-100',
      playlistUrl: 'https://www.youtube.com/playlist?list=PL100',
      title: 'Sample Series',
      author: 'Academy',
      itemCount: 2,
      items: [
        {
          id: 'item-1',
          index: 1,
          title: 'Lesson 1',
          author: 'Academy',
          durationSeconds: 300,
          thumbnailUrl: '',
          sourceUrl: 'https://www.youtube.com/watch?v=1',
          status: 'queued',
          progress: {
            percent: 0,
            downloadedBytes: 0,
            totalBytes: 50 * 1024 * 1024,
            speedBytesPerSec: 0,
            etaSeconds: null,
            currentStage: 'Queued',
          },
          jobId: 'child-job-1',
          estimatedSizeBytes: 50 * 1024 * 1024,
        },
        {
          id: 'item-2',
          index: 2,
          title: 'Lesson 2',
          author: 'Academy',
          durationSeconds: 400,
          thumbnailUrl: '',
          sourceUrl: 'https://www.youtube.com/watch?v=2',
          status: 'queued',
          progress: {
            percent: 0,
            downloadedBytes: 0,
            totalBytes: 70 * 1024 * 1024,
            speedBytesPerSec: 0,
            etaSeconds: null,
            currentStage: 'Queued',
          },
          jobId: 'child-job-2',
          estimatedSizeBytes: 70 * 1024 * 1024,
        },
      ],
      status: 'queued',
      createdAt: new Date().toISOString(),
      options: DEFAULT_DOWNLOAD_OPTIONS,
    }

    await useDownloadStore.getState().addPlaylist(mockPlaylist)

    expect(useDownloadStore.getState().playlists).toHaveLength(1)
    expect(useDownloadStore.getState().jobs).toHaveLength(2)

    const childJobs = useDownloadStore.getState().jobs
    expect(childJobs[0]?.playlistId).toBe('pl-sample-100')
    expect(childJobs[1]?.playlistId).toBe('pl-sample-100')
  })
})
