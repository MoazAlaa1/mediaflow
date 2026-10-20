import { create } from 'zustand'
import type {
  DownloadJob,
  DownloadStatus,
} from '@/domain/models/download-job'
import type { MediaType } from '@/domain/models/download-options'
import type { PlaylistJob } from '@/domain/models/playlist-job'
import { services } from '@/services/service-container'
import { useSettingsStore } from './settings-store'
import { useUIStore } from './ui-store'

export type SortField = 'date' | 'progress' | 'size' | 'title'
export type SortDirection = 'asc' | 'desc'

interface DownloadState {
  jobs: DownloadJob[]
  playlists: PlaylistJob[]
  isInitialized: boolean
  statusFilter: 'all' | DownloadStatus
  mediaTypeFilter: 'all' | MediaType
  sortBy: SortField
  sortDirection: SortDirection

  initQueue: () => Promise<void>
  addJob: (job: DownloadJob) => Promise<void>
  addPlaylist: (playlist: PlaylistJob) => Promise<void>
  startJob: (jobId: string) => Promise<void>
  pauseJob: (jobId: string) => Promise<void>
  resumeJob: (jobId: string) => Promise<void>
  cancelJob: (jobId: string) => Promise<void>
  retryJob: (jobId: string) => Promise<void>
  removeJob: (jobId: string) => Promise<void>

  pauseAll: () => Promise<void>
  resumeAll: () => Promise<void>
  cancelAll: () => Promise<void>
  clearCompleted: () => Promise<void>

  setStatusFilter: (status: 'all' | DownloadStatus) => void
  setMediaTypeFilter: (mediaType: 'all' | MediaType) => void
  setSorting: (field: SortField, direction: SortDirection) => void

  processQueue: () => void
}

let listenersSubscribed = false

export const useDownloadStore = create<DownloadState>((set, get) => ({
  jobs: [],
  playlists: [],
  isInitialized: false,
  statusFilter: 'all',
  mediaTypeFilter: 'all',
  sortBy: 'date',
  sortDirection: 'desc',

  initQueue: async () => {
    if (get().isInitialized) return

    const [savedJobs, savedPlaylists] = await Promise.all([
      services.queueRepo.loadJobs(),
      services.queueRepo.loadPlaylists(),
    ])

    set({
      jobs: savedJobs,
      playlists: savedPlaylists,
      isInitialized: true,
    })

    // Setup engine listeners once
    if (!listenersSubscribed) {
      listenersSubscribed = true

      services.engine.onProgress((jobId, progress) => {
        set((state) => {
          const updatedJobs = state.jobs.map((j) => (j.id === jobId ? { ...j, progress } : j))

          // Also update playlist item progress if part of a playlist
          const updatedPlaylists = state.playlists.map((pl) => {
            const hasItem = pl.items.some((item) => item.jobId === jobId)
            if (!hasItem) return pl

            return {
              ...pl,
              items: pl.items.map((item) =>
                item.jobId === jobId ? { ...item, progress } : item,
              ),
            }
          })

          return { jobs: updatedJobs, playlists: updatedPlaylists }
        })
      })

      services.engine.onStatusChange((jobId, status, error) => {
        set((state) => {
          const updatedJobs = state.jobs.map((j) => {
            if (j.id !== jobId) return j
            return {
              ...j,
              status,
              error: error || null,
              completedAt: status === 'completed' ? new Date().toISOString() : j.completedAt,
            }
          })

          const updatedPlaylists = state.playlists.map((pl) => {
            const hasItem = pl.items.some((item) => item.jobId === jobId)
            if (!hasItem) return pl

            const updatedItems = pl.items.map((item) =>
              item.jobId === jobId ? { ...item, status } : item,
            )

            const allCompleted = updatedItems.every((it) => it.status === 'completed')
            return {
              ...pl,
              items: updatedItems,
              status: allCompleted ? ('completed' as const) : pl.status,
            }
          })

          return { jobs: updatedJobs, playlists: updatedPlaylists }
        })

        // Save jobs and trigger queue progression
        const currentJobs = get().jobs
        services.queueRepo.saveJobs(currentJobs)
        services.queueRepo.savePlaylists(get().playlists)

        if (status === 'completed') {
          const finishedJob = get().jobs.find((j) => j.id === jobId)
          if (finishedJob) {
            useUIStore.getState().addToast({
              title: 'Download Completed',
              description: finishedJob.metadata.title,
              type: 'success',
            })
          }
          get().processQueue()
        } else if (status === 'failed') {
          useUIStore.getState().addToast({
            title: 'Download Failed',
            description: error?.message || 'Download could not be completed',
            type: 'error',
          })
          get().processQueue()
        }
      })
    }
  },

  addJob: async (job) => {
    set((state) => {
      const nextJobs = [job, ...state.jobs]
      services.queueRepo.saveJobs(nextJobs)
      return { jobs: nextJobs }
    })

    const autoStart = useSettingsStore.getState().settings.downloads.autoStartDownloads
    if (autoStart) {
      get().processQueue()
    }
  },

  addPlaylist: async (playlist) => {
    // Generate individual jobs for each playlist item
    const newJobs: DownloadJob[] = playlist.items.map((item, idx) => ({
      id: item.jobId,
      url: item.sourceUrl,
      metadata: {
        id: item.id,
        title: item.title,
        author: item.author,
        durationSeconds: item.durationSeconds,
        thumbnailUrl: item.thumbnailUrl,
        sourceUrl: item.sourceUrl,
        provider: 'mock',
        isPlaylist: true,
        playlistId: playlist.id,
        availableFormats: [],
      },
      options: playlist.options,
      status: 'queued',
      progress: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: item.estimatedSizeBytes || null,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentStage: 'Pending in queue',
      },
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      outputPath: null,
      playlistId: playlist.id,
      playlistIndex: idx + 1,
    }))

    set((state) => {
      const nextPlaylists = [playlist, ...state.playlists]
      const nextJobs = [...newJobs, ...state.jobs]
      services.queueRepo.savePlaylists(nextPlaylists)
      services.queueRepo.saveJobs(nextJobs)
      return { playlists: nextPlaylists, jobs: nextJobs }
    })

    const autoStart = useSettingsStore.getState().settings.downloads.autoStartDownloads
    if (autoStart) {
      get().processQueue()
    }
  },

  startJob: async (jobId) => {
    const job = get().jobs.find((j) => j.id === jobId)
    if (!job) return

    set((state) => ({
      jobs: state.jobs.map((j) =>
        j.id === jobId ? { ...j, status: 'downloading', startedAt: j.startedAt || new Date().toISOString() } : j,
      ),
    }))

    await services.engine.start(job)
  },

  pauseJob: async (jobId) => {
    await services.engine.pause(jobId)
    set((state) => {
      const nextJobs = state.jobs.map((j) =>
        j.id === jobId
          ? {
              ...j,
              status: 'paused' as const,
              progress: { ...j.progress, speedBytesPerSec: 0, etaSeconds: null },
            }
          : j,
      )
      services.queueRepo.saveJobs(nextJobs)
      return { jobs: nextJobs }
    })
    get().processQueue()
  },

  resumeJob: async (jobId) => {
    const job = get().jobs.find((j) => j.id === jobId)
    if (!job) return

    set((state) => ({
      jobs: state.jobs.map((j) => (j.id === jobId ? { ...j, status: 'downloading' } : j)),
    }))

    await services.engine.start(job)
  },

  cancelJob: async (jobId) => {
    await services.engine.cancel(jobId)
    set((state) => {
      const nextJobs = state.jobs.map((j) =>
        j.id === jobId
          ? {
              ...j,
              status: 'canceled' as const,
              progress: { ...j.progress, speedBytesPerSec: 0, etaSeconds: null },
            }
          : j,
      )
      services.queueRepo.saveJobs(nextJobs)
      return { jobs: nextJobs }
    })
    get().processQueue()
  },

  retryJob: async (jobId) => {
    const job = get().jobs.find((j) => j.id === jobId)
    if (!job) return
    await services.engine.retry(job)
  },

  removeJob: async (jobId) => {
    await services.engine.cancel(jobId)
    set((state) => {
      const nextJobs = state.jobs.filter((j) => j.id !== jobId)
      services.queueRepo.saveJobs(nextJobs)
      return { jobs: nextJobs }
    })
    get().processQueue()
  },

  pauseAll: async () => {
    const activeJobs = get().jobs.filter((j) => j.status === 'downloading')
    for (const job of activeJobs) {
      await services.engine.pause(job.id)
    }
    set((state) => ({
      jobs: state.jobs.map((j) =>
        j.status === 'downloading'
          ? { ...j, status: 'paused', progress: { ...j.progress, speedBytesPerSec: 0, etaSeconds: null } }
          : j,
      ),
    }))
    services.queueRepo.saveJobs(get().jobs)
  },

  resumeAll: async () => {
    const pausedJobs = get().jobs.filter((j) => j.status === 'paused' || j.status === 'queued')
    for (const job of pausedJobs) {
      set((state) => ({
        jobs: state.jobs.map((j) => (j.id === job.id ? { ...j, status: 'queued' } : j)),
      }))
    }
    get().processQueue()
  },

  cancelAll: async () => {
    const activeOrPaused = get().jobs.filter(
      (j) => j.status === 'downloading' || j.status === 'queued' || j.status === 'paused',
    )
    for (const job of activeOrPaused) {
      await services.engine.cancel(job.id)
    }
    set((state) => ({
      jobs: state.jobs.map((j) =>
        j.status === 'downloading' || j.status === 'queued' || j.status === 'paused'
          ? { ...j, status: 'canceled', progress: { ...j.progress, speedBytesPerSec: 0, etaSeconds: null } }
          : j,
      ),
    }))
    services.queueRepo.saveJobs(get().jobs)
  },

  clearCompleted: async () => {
    set((state) => {
      const remaining = state.jobs.filter(
        (j) => j.status !== 'completed' && j.status !== 'canceled',
      )
      services.queueRepo.saveJobs(remaining)
      return { jobs: remaining }
    })
  },

  setStatusFilter: (status) => set({ statusFilter: status }),
  setMediaTypeFilter: (mediaType) => set({ mediaTypeFilter: mediaType }),
  setSorting: (field, direction) => set({ sortBy: field, sortDirection: direction }),

  processQueue: () => {
    const { jobs } = get()
    const maxSimultaneous =
      useSettingsStore.getState().settings.performance.maxSimultaneousJobs || 3

    const downloadingCount = jobs.filter((j) => j.status === 'downloading').length
    const availableSlots = maxSimultaneous - downloadingCount

    if (availableSlots <= 0) return

    const nextQueued = jobs.filter((j) => j.status === 'queued').slice(0, availableSlots)
    for (const job of nextQueued) {
      get().startJob(job.id)
    }
  },
}))
