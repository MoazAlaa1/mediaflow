import { describe, it, expect } from 'vitest'
import { calculatePlaylistProgress } from '@/utils/progress-calculator'
import type { PlaylistItem } from '@/domain/models/playlist-job'

describe('Playlist Progress Calculator', () => {
  it('returns zeros for empty items list', () => {
    const res = calculatePlaylistProgress([])
    expect(res.totalItemsCount).toBe(0)
    expect(res.completedItemsCount).toBe(0)
    expect(res.itemsPercentage).toBe(0)
    expect(res.averageItemPercentage).toBe(0)
    expect(res.downloadedBytes).toBe(0)
    expect(res.weightedBytePercentage).toBe(0)
  })

  it('accurately distinguishes count completion from average item percentage and weighted bytes', () => {
    // Scenario:
    // Video 1 (Small): 10 MB total, 100% completed (10 MB downloaded) -> completed
    // Video 2 (Huge): 90 MB total, 50% completed (45 MB downloaded) -> downloading
    // Count-based completion: 1 out of 2 items = 50%
    // Average item percent: (100 + 50) / 2 = 75%
    // Weighted byte percentage: (10 + 45) / (10 + 90) = 55 / 100 = 55%

    const items: PlaylistItem[] = [
      {
        id: 'item-1',
        index: 1,
        title: 'Short Intro',
        author: 'Creator',
        durationSeconds: 60,
        thumbnailUrl: '',
        sourceUrl: '',
        status: 'completed',
        progress: {
          percent: 100,
          downloadedBytes: 10 * 1024 * 1024,
          totalBytes: 10 * 1024 * 1024,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          currentStage: 'Completed',
        },
        jobId: 'job-1',
      },
      {
        id: 'item-2',
        index: 2,
        title: 'Full Feature Film',
        author: 'Creator',
        durationSeconds: 3600,
        thumbnailUrl: '',
        sourceUrl: '',
        status: 'downloading',
        progress: {
          percent: 50,
          downloadedBytes: 45 * 1024 * 1024,
          totalBytes: 90 * 1024 * 1024,
          speedBytesPerSec: 5 * 1024 * 1024, // 5 MB/s
          etaSeconds: 9, // (45 MB remaining / 5 MB/s)
          currentStage: 'Streaming',
        },
        jobId: 'job-2',
      },
    ]

    const metrics = calculatePlaylistProgress(items)

    expect(metrics.totalItemsCount).toBe(2)
    expect(metrics.completedItemsCount).toBe(1)
    expect(metrics.itemsPercentage).toBe(50) // Count-based: 50%
    expect(metrics.averageItemPercentage).toBe(75) // Mean of percents: 75%
    expect(metrics.weightedBytePercentage).toBe(55) // Weighted bytes: 55%
    expect(metrics.downloadedBytes).toBe(55 * 1024 * 1024)
    expect(metrics.aggregateSpeedBytesPerSec).toBe(5 * 1024 * 1024)
    expect(metrics.aggregateEtaSeconds).toBe(9)
  })

  it('handles items with indeterminate total bytes', () => {
    const items: PlaylistItem[] = [
      {
        id: 'item-1',
        index: 1,
        title: 'Live Stream Chunk',
        author: 'Creator',
        durationSeconds: 120,
        thumbnailUrl: '',
        sourceUrl: '',
        status: 'downloading',
        progress: {
          percent: 30,
          downloadedBytes: 5 * 1024 * 1024,
          totalBytes: null, // unknown total size
          speedBytesPerSec: 1024 * 1024,
          etaSeconds: null,
          currentStage: 'Streaming',
        },
        jobId: 'job-1',
      },
    ]

    const metrics = calculatePlaylistProgress(items)
    expect(metrics.hasIndeterminateItems).toBe(true)
    expect(metrics.totalBytes).toBeNull()
    expect(metrics.itemsPercentage).toBe(0)
    expect(metrics.averageItemPercentage).toBe(30)
  })
})
