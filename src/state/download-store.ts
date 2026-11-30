import { create } from 'zustand'
import type {
  DownloadJob,
  DownloadStatus,
} from '@/domain/models/download-job'
import type { MediaType } from '@/domain/models/download-options'
import type { PlaylistJob } from '@/domain/models/playlist-job'
import { services } from '@/services/service-container'
import { QueueScheduler } from '@/services/engine/queue-scheduler'
import { reconcileQueueWithStorage, cleanupOrphanedTempFiles } from '@/services/engine/queue-reconciler'
import { platformService } from '@/services/platform/platform-service'
import { useSettingsStore } from './settings-store'
import { useUIStore } from './ui-store'

export type SortField = 'date' | 'progress' | 'size' | 'title'
export type SortDirection = 'asc' | 'desc'

interface DownloadState {
  jobs: DownloadJob[]
  playlists: PlaylistJob[]
  isInitialized: boolean
  isOnline: boolean
  statusFilter: 'all' | DownloadStatus
  mediaTypeFilter: 'all' | MediaType
  searchQuery: string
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
  retryAllFailed: () => Promise<void>
  clearCompleted: () => Promise<void>

  stopPlaylist: (playlistId: string) => Promise<void>
  retryFailedPlaylistItems: (playlistId: string) => Promise<void>

  setStatusFilter: (status: 'all' | DownloadStatus) => void
  setMediaTypeFilter: (mediaType: 'all' | MediaType) => void
  setSearchQuery: (query: string) => void
  setSorting: (field: SortField, direction: SortDirection) => void

  processQueue: () => void
}

let listenersSubscribed = false
let isProcessingQueue = false
let lastFailureNotificationTime = 0
const scheduler = new QueueScheduler()

export const useDownloadStore = create<DownloadState>((set, get) => ({
  jobs: [],
  playlists: [],
  isInitialized: false,
  isOnline: true,
  statusFilter: 'all',
  mediaTypeFilter: 'all',
  searchQuery: '',
  sortBy: 'date',
  sortDirection: 'desc',

  initQueue: async () => {
    if (get().isInitialized) return

    const [savedJobs, savedPlaylists] = await Promise.all([
      services.queueRepo.loadJobs(),
      services.queueRepo.loadPlaylists(),
    ])

    // Reconcile saved jobs with actual storage (.part and final files)
    const { reconciledJobs } = await reconcileQueueWithStorage(savedJobs, services.storage)
    await cleanupOrphanedTempFiles(services.storage, reconciledJobs)

    set({
      jobs: reconciledJobs,
      playlists: savedPlaylists,
      isInitialized: true,
      isOnline: platformService.isOnline(),
    })

    // Setup network listener
    platformService.onNetworkChange((online) => {
      set({ isOnline: online })
      if (!online) {
        useUIStore.getState().addToast({
          title: 'Network Disconnected',
          description: 'Downloads may pause until connection is restored.',
          type: 'warning',
        })
      } else {
        useUIStore.getState().addToast({
          title: 'Network Restored',
          description: 'Resuming pending downloads...',
          type: 'info',
        })
        get().processQueue()
      }
    })

    // Setup engine listeners once via typed event bridge
    if (!listenersSubscribed) {
      listenersSubscribed = true

      services.eventBridge.onJobProgress((event) => {
        set((state) => {
          const target = state.jobs.find((j) => j.id === event.jobId)
          if (!target) return state

          // Stale or out-of-order event check
          if (event.seq <= (target.eventSeq || 0)) {
            return state
          }

          const updatedJobs = state.jobs.map((j) =>
            j.id === event.jobId ? { ...j, progress: event.progress, eventSeq: event.seq } : j,
          )

          // Also update playlist item progress if part of a playlist
          const updatedPlaylists = state.playlists.map((pl) => {
            const hasItem = pl.items.some((item) => item.jobId === event.jobId)
            if (!hasItem) return pl

            return {
              ...pl,
              items: pl.items.map((item) =>
                item.jobId === event.jobId ? { ...item, progress: event.progress } : item,
              ),
            }
          })

          return { jobs: updatedJobs, playlists: updatedPlaylists }
        })
      })

      services.eventBridge.onJobStatusChange((event) => {
        set((state) => {
          const target = state.jobs.find((j) => j.id === event.jobId)
          if (!target) return state

          if (event.seq <= (target.eventSeq || 0)) {
            return state
          }

          const updatedJobs = state.jobs.map((j) => {
            if (j.id !== event.jobId) return j
            return {
              ...j,
              status: event.status,
              error: event.error ?? null,
              outputPath: event.outputPath || j.outputPath,
              completedAt: event.status === 'completed' ? new Date().toISOString() : j.completedAt,
              eventSeq: event.seq,
            }
          })

          const updatedPlaylists = state.playlists.map((pl) => {
            const hasItem = pl.items.some((item) => item.jobId === event.jobId)
            if (!hasItem) return pl

            const updatedItems = pl.items.map((item) =>
              item.jobId === event.jobId ? { ...item, status: event.status } : item,
            )

            const allCompleted = updatedItems.length > 0 && updatedItems.every((it) => it.status === 'completed')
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

        if (event.status === 'completed') {
          const finishedJob = get().jobs.find((j) => j.id === event.jobId)
          if (finishedJob) {
            useUIStore.getState().addToast({
              title: 'Download Completed',
              description: finishedJob.metadata.title,
              type: 'success',
            })

            if (useSettingsStore.getState().settings.notifications.notifyOnCompletion) {
              platformService.sendNotification('Download Completed', {
                body: finishedJob.metadata.title,
              })
            }
          }
          get().processQueue()
        } else if (event.status === 'failed') {
          useUIStore.getState().addToast({
            title: 'Download Failed',
            description: event.error?.message || 'Download could not be completed',
            type: 'error',
          })

          const now = Date.now()
          if (
            useSettingsStore.getState().settings.notifications.notifyOnFailure &&
            now - lastFailureNotificationTime > 3000
          ) {
            lastFailureNotificationTime = now
            platformService.sendNotification('Download Failed', {
              body: event.error?.message || 'Download could not be completed',
            })
          }
          get().processQueue()
        }
      })
    }
  },

  addJob: async (job) => {
    // Prevent duplicate scheduling of the same job
    if (get().jobs.some((j) => j.id === job.id)) {
      return
    }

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
    // Prevent duplicate scheduling of the same playlist
    if (get().playlists.some((p) => p.id === playlist.id)) {
      return
    }

    const existingJobIds = new Set(get().jobs.map((j) => j.id))

    // Generate individual jobs for each playlist item (skipping duplicate job IDs)
    const newJobs: DownloadJob[] = playlist.items
      .filter((item) => !existingJobIds.has(item.jobId))
      .map((item, idx) => ({
        id: item.jobId,
        url: item.sourceUrl,
        metadata: {
          id: item.id,
          title: item.title,
          author: item.author,
          durationSeconds: item.durationSeconds,
          thumbnailUrl: item.thumbnailUrl,
          sourceUrl: item.sourceUrl,
          provider: playlist.playlistUrl.includes('youtube') || playlist.playlistUrl.includes('youtu.be') ? 'youtube' : 'generic',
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
        canResume: true,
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

    set((state) => {
      const nextJobs = state.jobs.map((j) =>
        j.id === jobId
          ? {
              ...j,
              status: 'queued' as const,
              retryCount: 0,
              error: null,
              progress: {
                ...j.progress,
                percent: 0,
                downloadedBytes: 0,
                speedBytesPerSec: 0,
                etaSeconds: null,
                currentStage: 'Pending in queue',
              },
            }
          : j,
      )
      services.queueRepo.saveJobs(nextJobs)
      return { jobs: nextJobs }
    })

    get().processQueue()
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
    const activeOrQueued = get().jobs.filter(
      (j) => j.status === 'downloading' || j.status === 'queued',
    )
    for (const job of activeOrQueued) {
      if (job.status === 'downloading') {
        await services.engine.pause(job.id)
      }
    }
    set((state) => ({
      jobs: state.jobs.map((j) =>
        j.status === 'downloading' || j.status === 'queued'
          ? { ...j, status: 'paused', progress: { ...j.progress, speedBytesPerSec: 0, etaSeconds: null } }
          : j,
      ),
    }))
    services.queueRepo.saveJobs(get().jobs)
    platformService.releaseWakeLock()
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
    platformService.releaseWakeLock()
  },

  retryAllFailed: async () => {
    const failedJobs = get().jobs.filter((j) => j.status === 'failed')
    if (failedJobs.length === 0) return

    const failedIds = new Set(failedJobs.map((j) => j.id))
    set((state) => {
      const nextJobs = state.jobs.map((j) =>
        failedIds.has(j.id)
          ? {
              ...j,
              status: 'queued' as const,
              retryCount: 0,
              error: null,
              progress: {
                ...j.progress,
                percent: 0,
                downloadedBytes: 0,
                speedBytesPerSec: 0,
                etaSeconds: null,
                currentStage: 'Pending in queue',
              },
            }
          : j,
      )

      const nextPlaylists = state.playlists.map((pl) => {
        const hasFailedItem = pl.items.some((it) => failedIds.has(it.jobId))
        if (!hasFailedItem) return pl
        return {
          ...pl,
          status: 'queued' as const,
          items: pl.items.map((it) =>
            failedIds.has(it.jobId) ? { ...it, status: 'queued' as const } : it,
          ),
        }
      })

      services.queueRepo.saveJobs(nextJobs)
      services.queueRepo.savePlaylists(nextPlaylists)
      return { jobs: nextJobs, playlists: nextPlaylists }
    })

    useUIStore.getState().addToast({
      title: 'Retrying Downloads',
      description: `Re-queued ${failedJobs.length} failed jobs for download`,
      type: 'info',
    })

    get().processQueue()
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

  stopPlaylist: async (playlistId: string) => {
    const plJobs = get().jobs.filter(
      (j) => j.playlistId === playlistId && (j.status === 'downloading' || j.status === 'queued'),
    )
    for (const job of plJobs) {
      await services.engine.pause(job.id)
    }
    set((state) => ({
      jobs: state.jobs.map((j) =>
        j.playlistId === playlistId && (j.status === 'downloading' || j.status === 'queued')
          ? { ...j, status: 'paused', progress: { ...j.progress, speedBytesPerSec: 0, etaSeconds: null } }
          : j,
      ),
      playlists: state.playlists.map((pl) =>
        pl.id === playlistId && pl.status !== 'completed' ? { ...pl, status: 'paused' as const } : pl,
      ),
    }))
    services.queueRepo.saveJobs(get().jobs)
    services.queueRepo.savePlaylists(get().playlists)
  },

  retryFailedPlaylistItems: async (playlistId: string) => {
    const failedJobs = get().jobs.filter(
      (j) => j.playlistId === playlistId && (j.status === 'failed' || j.status === 'canceled'),
    )
    if (failedJobs.length === 0) return

    const failedIds = new Set(failedJobs.map((j) => j.id))
    set((state) => {
      const nextJobs = state.jobs.map((j) =>
        failedIds.has(j.id)
          ? {
              ...j,
              status: 'queued' as const,
              retryCount: 0,
              error: null,
              progress: {
                ...j.progress,
                percent: 0,
                downloadedBytes: 0,
                speedBytesPerSec: 0,
                etaSeconds: null,
                currentStage: 'Pending in queue',
              },
            }
          : j,
      )

      const nextPlaylists = state.playlists.map((pl) =>
        pl.id === playlistId
          ? {
              ...pl,
              status: 'queued' as const,
              items: pl.items.map((it) =>
                failedIds.has(it.jobId) ? { ...it, status: 'queued' as const } : it,
              ),
            }
          : pl,
      )

      services.queueRepo.saveJobs(nextJobs)
      services.queueRepo.savePlaylists(nextPlaylists)
      return { jobs: nextJobs, playlists: nextPlaylists }
    })

    useUIStore.getState().addToast({
      title: 'Retrying Playlist Items',
      description: `Re-queued ${failedJobs.length} playlist items for download`,
      type: 'info',
    })

    get().processQueue()
  },

  setStatusFilter: (status) => set({ statusFilter: status }),
  setMediaTypeFilter: (mediaType) => set({ mediaTypeFilter: mediaType }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  setSorting: (field, direction) => set({ sortBy: field, sortDirection: direction }),

  processQueue: () => {
    if (isProcessingQueue) return
    isProcessingQueue = true

    try {
      const { jobs } = get()
      const maxSimultaneous =
        useSettingsStore.getState().settings.performance.maxSimultaneousJobs || 3

      scheduler.updateConfig({ maxGlobalConcurrency: maxSimultaneous })

      const activeJobIds = new Set(
        jobs.filter((j) => j.status === 'downloading' || j.status === 'analyzing').map((j) => j.id),
      )

      const nextJobs = scheduler.selectNextJobsToRun(jobs, activeJobIds)
      for (const job of nextJobs) {
        get().startJob(job.id)
      }

      if (activeJobIds.size > 0 || nextJobs.length > 0) {
        platformService.acquireWakeLock()
      } else {
        platformService.releaseWakeLock()
      }
    } finally {
      isProcessingQueue = false
    }
  },
}))
