import type { PlaylistItem, PlaylistProgress } from '@/domain/models/playlist-job'

export interface DetailedPlaylistMetrics {
  completedItemsCount: number
  totalItemsCount: number
  itemsPercentage: number // percentage of items completed (count based)
  averageItemPercentage: number // mean of each item's percent progress
  downloadedBytes: number
  totalBytes: number | null
  weightedBytePercentage: number | null
  aggregateSpeedBytesPerSec: number
  aggregateEtaSeconds: number | null
  hasIndeterminateItems: boolean
}

/**
 * Calculates playlist-level progress and metrics, explicitly distinguishing:
 * 1. Count completion percentage (completed items / total items)
 * 2. Average of item percentages (sum of each item's percent / total items)
 * 3. Weighted byte completion (sum of downloaded bytes / sum of total bytes)
 */
export function calculatePlaylistProgress(items: PlaylistItem[]): PlaylistProgress & DetailedPlaylistMetrics {
  const totalItemsCount = items.length
  if (totalItemsCount === 0) {
    return {
      completedItemsCount: 0,
      totalItemsCount: 0,
      itemsPercentage: 0,
      averageItemPercentage: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      weightedBytePercentage: 0,
      aggregateSpeedBytesPerSec: 0,
      aggregateEtaSeconds: null,
      hasIndeterminateItems: false,
    }
  }

  let completedItemsCount = 0
  let totalPercentSum = 0
  let downloadedBytes = 0
  let totalBytesSum = 0
  let hasIndeterminateItems = false
  let aggregateSpeedBytesPerSec = 0

  for (const item of items) {
    if (item.status === 'completed') {
      completedItemsCount++
    }

    const itemProgress = item.progress
    totalPercentSum += itemProgress.percent || 0

    downloadedBytes += itemProgress.downloadedBytes || 0

    if (itemProgress.totalBytes !== null && itemProgress.totalBytes > 0) {
      totalBytesSum += itemProgress.totalBytes
    } else if (item.estimatedSizeBytes && item.estimatedSizeBytes > 0) {
      totalBytesSum += item.estimatedSizeBytes
    } else {
      hasIndeterminateItems = true
    }

    if (item.status === 'downloading') {
      aggregateSpeedBytesPerSec += itemProgress.speedBytesPerSec || 0
    }
  }

  let itemsPercentage = Math.round((completedItemsCount / totalItemsCount) * 100)
  let averageItemPercentage = Math.round(totalPercentSum / totalItemsCount)

  // Weighted byte percentage is only mathematically meaningful if we have size info
  let weightedBytePercentage: number | null = null
  let aggregateEtaSeconds: number | null = null

  if (totalBytesSum > 0) {
    weightedBytePercentage = Math.round((downloadedBytes / totalBytesSum) * 100)
    const remainingBytes = Math.max(0, totalBytesSum - downloadedBytes)
    if (aggregateSpeedBytesPerSec > 0 && remainingBytes > 0) {
      aggregateEtaSeconds = Math.round(remainingBytes / aggregateSpeedBytesPerSec)
    }
  }

  // Strict compliance: Never report 100% until all required items have completed successfully
  if (completedItemsCount < totalItemsCount) {
    itemsPercentage = Math.min(99, itemsPercentage)
    averageItemPercentage = Math.min(99, averageItemPercentage)
    if (weightedBytePercentage !== null) {
      weightedBytePercentage = Math.min(99, weightedBytePercentage)
    }
  }

  return {
    completedItemsCount,
    totalItemsCount,
    itemsPercentage,
    averageItemPercentage,
    downloadedBytes,
    totalBytes: hasIndeterminateItems ? null : totalBytesSum,
    weightedBytePercentage,
    aggregateSpeedBytesPerSec,
    aggregateEtaSeconds,
    hasIndeterminateItems,
  }
}
