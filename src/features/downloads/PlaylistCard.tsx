import * as React from 'react'
import {
  Layers,
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  X,
  Gauge,
  Hourglass,
  RotateCcw,
} from 'lucide-react'
import type { PlaylistJob } from '@/domain/models/playlist-job'
import { Badge } from '@/components/common/Badge'
import { ProgressBar } from '@/components/common/ProgressBar'
import { calculatePlaylistProgress } from '@/utils/progress-calculator'
import { formatBytes, formatDuration, formatEta, formatSpeed } from '@/utils/formatters'
import { useDownloadStore } from '@/state/download-store'
import { cn } from '@/utils/cn'

export interface PlaylistCardProps {
  playlist: PlaylistJob
}

export const PlaylistCard: React.FC<PlaylistCardProps> = ({ playlist }) => {
  const [isExpanded, setIsExpanded] = React.useState(true)
  const resumeJob = useDownloadStore((state) => state.resumeJob)
  const cancelJob = useDownloadStore((state) => state.cancelJob)
  const stopPlaylist = useDownloadStore((state) => state.stopPlaylist)
  const retryFailedPlaylistItems = useDownloadStore((state) => state.retryFailedPlaylistItems)

  const metrics = calculatePlaylistProgress(playlist.items)

  const isDownloading = playlist.items.some((it) => it.status === 'downloading')
  const hasFailedItems = playlist.items.some((it) => it.status === 'failed')
  const isAllCompleted = metrics.completedItemsCount === metrics.totalItemsCount && metrics.totalItemsCount > 0

  const handlePauseAllItems = () => {
    stopPlaylist(playlist.id)
  }


  const handleResumeAllItems = () => {
    for (const it of playlist.items) {
      if (it.status === 'paused' || it.status === 'queued') {
        resumeJob(it.jobId)
      }
    }
  }

  const handleCancelAllItems = () => {
    for (const it of playlist.items) {
      cancelJob(it.jobId)
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 shadow-md backdrop-blur-sm overflow-hidden light:bg-white light:border-slate-200">
      {/* Playlist Top Summary Banner */}
      <div className="p-5 border-b border-slate-800/80 light:border-slate-200">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-600 flex items-center justify-center text-white shrink-0 shadow-md">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <Badge variant="info" size="sm">
                  Playlist
                </Badge>
                <span className="text-xs text-slate-400 truncate">{playlist.author}</span>
                <span className="text-[11px] font-mono text-cyan-400">
                  {playlist.options.quality} • {playlist.options.format.toUpperCase()}
                </span>
              </div>
              <h3 className="text-base font-semibold text-slate-100 truncate light:text-slate-900">
                {playlist.title}
              </h3>
            </div>
          </div>

          {/* Quick Playlist Controls */}
          <div className="flex items-center gap-2 self-end sm:self-center">
            {isDownloading ? (
              <button
                onClick={handlePauseAllItems}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800/80 text-xs font-medium text-amber-400 hover:bg-slate-700 transition-colors flex items-center gap-1.5 light:bg-slate-100 light:border-slate-300"
                title="Pause all playlist items"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Pause</span>
              </button>
            ) : (
              <button
                onClick={handleResumeAllItems}
                disabled={isAllCompleted}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800/80 text-xs font-medium text-emerald-400 hover:bg-slate-700 transition-colors flex items-center gap-1.5 disabled:opacity-50 light:bg-slate-100 light:border-slate-300"
                title="Resume playlist download"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume</span>
              </button>
            )}

            {hasFailedItems && (
              <button
                onClick={() => retryFailedPlaylistItems(playlist.id)}
                className="px-2.5 py-1.5 rounded-lg border border-rose-800/60 bg-rose-950/40 text-xs font-medium text-rose-300 hover:bg-rose-900/50 transition-colors flex items-center gap-1.5 light:bg-rose-50 light:border-rose-300 light:text-rose-700"
                title="Retry failed items in playlist"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry Failed</span>
              </button>
            )}

            <button
              onClick={handleCancelAllItems}
              className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors light:border-slate-300 light:hover:bg-slate-100"
              title="Cancel all playlist jobs"
            >
              <X className="w-4 h-4" />
            </button>

            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors light:border-slate-300 light:hover:bg-slate-100"
              title={isExpanded ? 'Collapse item list' : 'Expand item list'}
            >
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Aggregate Progress and Distinction */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-800/60 light:border-slate-200 text-xs">
          {/* Left: Overall Completion vs Average Item % */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-slate-400 font-medium">
                Item Count Completion ({metrics.completedItemsCount}/{metrics.totalItemsCount} finished)
              </span>
              <span className="font-mono font-semibold text-slate-200 light:text-slate-800">
                {metrics.itemsPercentage}%
              </span>
            </div>
            <ProgressBar
              percent={metrics.itemsPercentage}
              size="md"
              variant={isAllCompleted ? 'emerald' : 'cyan'}
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Average Item Progress: {metrics.averageItemPercentage}%</span>
              {metrics.weightedBytePercentage !== null && (
                <span className="font-mono text-cyan-400">
                  Weighted Byte Progress: {metrics.weightedBytePercentage}%
                </span>
              )}
            </div>
          </div>

          {/* Right: Aggregate Bytes, Speed & ETA */}
          <div className="flex flex-col justify-between space-y-1 bg-slate-950/40 p-2.5 rounded-xl border border-slate-800/60 light:bg-slate-50 light:border-slate-200">
            <div className="flex justify-between items-center font-mono">
              <span className="text-slate-400">Aggregate Bytes:</span>
              <span className="text-slate-200 font-semibold light:text-slate-800">
                {formatBytes(metrics.downloadedBytes)} / {formatBytes(metrics.totalBytes)}
              </span>
            </div>

            <div className="flex justify-between items-center font-mono text-[11px]">
              <div className="flex items-center gap-1.5 text-cyan-400">
                <Gauge className="w-3.5 h-3.5" />
                <span>Total Speed: {formatSpeed(metrics.aggregateSpeedBytesPerSec)}</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-400">
                <Hourglass className="w-3.5 h-3.5 text-slate-500" />
                <span>Playlist ETA: {formatEta(metrics.aggregateEtaSeconds)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Accordion List of Individual Playlist Items */}
      {isExpanded && (
        <div className="divide-y divide-slate-800/80 light:divide-slate-200 max-h-96 overflow-y-auto">
          {playlist.items.map((item, index) => {
            const isItemDownloading = item.status === 'downloading'
            const isItemCompleted = item.status === 'completed'

            return (
              <div
                key={item.id}
                className={cn(
                  'flex items-center gap-3 p-3 text-xs transition-colors hover:bg-slate-800/40 light:hover:bg-slate-50',
                  isItemDownloading && 'bg-cyan-950/20 light:bg-cyan-50/50',
                )}
              >
                {/* Index badge */}
                <span className="w-6 text-center font-mono text-slate-500 font-semibold shrink-0">
                  #{index + 1}
                </span>

                {/* Mini thumbnail */}
                <div className="w-16 h-10 rounded overflow-hidden bg-slate-950 shrink-0 relative">
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <span className="absolute bottom-0 right-0 px-1 bg-black/80 text-[9px] font-mono text-white">
                    {formatDuration(item.durationSeconds)}
                  </span>
                </div>

                {/* Title & Stage */}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-200 truncate light:text-slate-800">
                      {item.title}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {item.progress.percent}%
                    </span>
                  </div>

                  <ProgressBar
                    percent={item.progress.percent}
                    size="sm"
                    variant={isItemCompleted ? 'emerald' : 'cyan'}
                  />
                </div>

                {/* Metrics */}
                <div className="hidden sm:flex flex-col items-end font-mono text-[11px] text-slate-400 shrink-0 w-28">
                  <span>{formatBytes(item.progress.downloadedBytes)}</span>
                  <span className="text-[10px] text-cyan-400">
                    {item.status === 'downloading' ? formatSpeed(item.progress.speedBytesPerSec) : item.status}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
