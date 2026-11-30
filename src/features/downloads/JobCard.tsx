import * as React from 'react'
import {
  Play,
  Pause,
  RotateCcw,
  X,
  Trash2,
  FolderOpen,
  Clock,
  Gauge,
  Hourglass,
  Film,
  Music,
  AlertTriangle,
  Share2,
} from 'lucide-react'
import type { DownloadJob, DownloadStatus } from '@/domain/models/download-job'
import { Badge } from '@/components/common/Badge'
import { ProgressBar } from '@/components/common/ProgressBar'
import { formatBytes, formatDuration, formatEta, formatSpeed } from '@/utils/formatters'
import { useDownloadStore } from '@/state/download-store'
import { services } from '@/services/service-container'
import { platformService } from '@/services/platform/platform-service'
import { cn } from '@/utils/cn'

export interface JobCardProps {
  job: DownloadJob
  isCompact?: boolean
}

export const JobCard: React.FC<JobCardProps> = ({ job }) => {
  const pauseJob = useDownloadStore((state) => state.pauseJob)
  const resumeJob = useDownloadStore((state) => state.resumeJob)
  const cancelJob = useDownloadStore((state) => state.cancelJob)
  const retryJob = useDownloadStore((state) => state.retryJob)
  const removeJob = useDownloadStore((state) => state.removeJob)

  const { status, progress, metadata, options } = job

  const getStatusBadge = (s: DownloadStatus) => {
    switch (s) {
      case 'downloading':
        return <Badge variant="info">Downloading</Badge>
      case 'completed':
        return <Badge variant="success">Completed</Badge>
      case 'paused':
        return <Badge variant="warning">Paused</Badge>
      case 'queued':
        return <Badge variant="neutral">Queued</Badge>
      case 'analyzing':
        return <Badge variant="default">Analyzing</Badge>
      case 'failed':
        return <Badge variant="destructive">Failed</Badge>
      case 'canceled':
        return <Badge variant="outline">Canceled</Badge>
    }
  }

  const handleOpenFolder = () => {
    const targetFolder = job.outputPath || options.outputFolder
    services.fsService.openInFolder(targetFolder)
  }

  const isDownloading = status === 'downloading'
  const isPaused = status === 'paused'
  const isCompleted = status === 'completed'
  const isFailed = status === 'failed'
  const isQueued = status === 'queued'

  const progressVariant =
    status === 'completed'
      ? 'emerald'
      : status === 'failed'
        ? 'rose'
        : status === 'paused'
          ? 'amber'
          : 'cyan'

  return (
    <div
      className={cn(
        'group relative rounded-xl border bg-slate-900/70 p-4 transition-all duration-200 shadow-sm backdrop-blur-sm light:bg-white light:border-slate-200',
        isDownloading
          ? 'border-cyan-500/40 shadow-cyan-950/20'
          : 'border-slate-800 hover:border-slate-700 light:hover:border-slate-300',
      )}
    >
      <div className="flex flex-col sm:flex-row gap-4">
        {/* Media Thumbnail */}
        <div className="relative w-full sm:w-40 h-24 rounded-lg overflow-hidden bg-slate-950 border border-slate-800 shrink-0 light:bg-slate-100">
          <img
            src={metadata.thumbnailUrl}
            alt={metadata.title}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />

          {/* Media Format / Type Overlay */}
          <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-xs text-[10px] font-mono text-cyan-300 uppercase flex items-center gap-1">
            {options.mediaType === 'audio' ? (
              <Music className="w-3 h-3 text-cyan-400" />
            ) : (
              <Film className="w-3 h-3 text-cyan-400" />
            )}
            <span>{options.format}</span>
          </div>

          {/* Duration overlay */}
          <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-xs text-[10px] font-mono text-slate-200 flex items-center gap-1">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>{formatDuration(metadata.durationSeconds)}</span>
          </div>
        </div>

        {/* Info & Metrics Column */}
        <div className="flex-1 min-w-0 flex flex-col justify-between">
          <div>
            {/* Top row: Status, Quality Tag, Author */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2">
                {getStatusBadge(status)}
                <span className="px-2 py-0.5 rounded bg-slate-800/80 text-[11px] font-mono text-slate-300 border border-slate-700/60 light:bg-slate-100 light:text-slate-700 light:border-slate-300">
                  {options.quality}
                </span>
                {job.playlistIndex !== null && (
                  <span className="text-[11px] text-slate-400 font-mono">
                    Part #{job.playlistIndex}
                  </span>
                )}
              </div>

              {/* Author / Channel */}
              <span className="text-xs text-slate-400 truncate max-w-[180px] light:text-slate-500">
                {metadata.author}
              </span>
            </div>

            {/* Video Title */}
            <h4 className="text-sm font-semibold text-slate-100 line-clamp-1 group-hover:text-cyan-300 transition-colors light:text-slate-900 light:group-hover:text-cyan-700">
              {metadata.title}
            </h4>
          </div>

          {/* Progress Bar & Current Stage */}
          <div className="my-2.5 space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="text-[11px] text-slate-400 truncate">
                {progress.currentStage || 'Ready'}
              </span>
              <span className="font-mono font-semibold text-slate-200 light:text-slate-800">
                {progress.percent}%
              </span>
            </div>

            <ProgressBar
              percent={progress.percent}
              size="md"
              variant={progressVariant}
              isIndeterminate={isDownloading && progress.percent === 0}
            />
          </div>

          {/* Real-time Metrics Row */}
          <div className="flex flex-wrap items-center justify-between gap-y-2 text-xs text-slate-400 light:text-slate-600">
            {/* Downloaded / Total Bytes */}
            <div className="flex items-center gap-1.5 font-mono">
              <span>{formatBytes(progress.downloadedBytes)}</span>
              <span>/</span>
              <span>{formatBytes(progress.totalBytes)}</span>
            </div>

            {/* Speed & ETA */}
            <div className="flex items-center gap-3 font-mono text-[11px]">
              {isDownloading && (
                <>
                  <div className="flex items-center gap-1 text-cyan-400 light:text-cyan-600">
                    <Gauge className="w-3.5 h-3.5" />
                    <span>{formatSpeed(progress.speedBytesPerSec)}</span>
                  </div>
                  <div className="flex items-center gap-1 text-slate-300 light:text-slate-700">
                    <Hourglass className="w-3.5 h-3.5 text-slate-500" />
                    <span>ETA: {formatEta(progress.etaSeconds)}</span>
                  </div>
                </>
              )}

              {isPaused && <span className="text-amber-400">Paused</span>}
              {isQueued && <span className="text-slate-500">Waiting for slot</span>}
              {isCompleted && <span className="text-emerald-400 font-medium">Finished</span>}
            </div>
          </div>

          {/* Error notice if failed */}
          {isFailed && job.error && (
            <div className="mt-2 flex items-center gap-2 p-2 rounded-lg bg-rose-950/40 border border-rose-800/40 text-xs text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="truncate">{job.error.message}</span>
            </div>
          )}
        </div>

        {/* Action Buttons Column */}
        <div className="flex sm:flex-col items-center justify-end sm:justify-center gap-1.5 border-t sm:border-t-0 sm:border-l border-slate-800/80 pt-2 sm:pt-0 sm:pl-3 light:border-slate-200">
          {/* Pause / Resume */}
          {isDownloading ? (
            <button
              onClick={() => pauseJob(job.id)}
              disabled={job.canResume === false}
              className={cn(
                'p-2 rounded-lg transition-colors',
                job.canResume === false
                  ? 'text-slate-600 cursor-not-allowed'
                  : 'text-slate-400 hover:text-amber-400 hover:bg-slate-800 light:hover:bg-slate-100',
              )}
              title={
                job.canResume === false
                  ? 'Pause not supported by transport'
                  : 'Pause download'
              }
              aria-label={
                job.canResume === false
                  ? 'Pause not supported by transport'
                  : 'Pause download'
              }
            >
              <Pause className="w-4 h-4" />
            </button>
          ) : isPaused || isQueued ? (
            <button
              onClick={() => resumeJob(job.id)}
              className="p-2 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-slate-800 transition-colors light:hover:bg-slate-100"
              title={
                isPaused && job.canResume === false
                  ? 'Restart download from beginning (Server does not support Range resume)'
                  : 'Resume download'
              }
              aria-label={
                isPaused && job.canResume === false
                  ? 'Restart download'
                  : 'Resume download'
              }
            >
              <Play className="w-4 h-4" />
            </button>
          ) : null}


          {/* Retry on fail / cancel */}
          {(isFailed || status === 'canceled') && (
            <button
              onClick={() => retryJob(job.id)}
              className="p-2 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-800 transition-colors light:hover:bg-slate-100"
              title="Retry download"
              aria-label="Retry download"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          {/* Open folder on completed */}
          {isCompleted && (
            <>
              <button
                onClick={handleOpenFolder}
                className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-800 transition-colors light:hover:bg-slate-100"
                title="Open destination folder"
                aria-label="Open destination folder"
              >
                <FolderOpen className="w-4 h-4" />
              </button>
              <button
                onClick={() => platformService.shareMedia(metadata.title, job.outputPath || job.url)}
                className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-800 transition-colors light:hover:bg-slate-100"
                title="Share media file"
                aria-label="Share media file"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Cancel active */}
          {(isDownloading || isPaused || isQueued) && (
            <button
              onClick={() => cancelJob(job.id)}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors light:hover:bg-slate-100"
              title="Cancel download"
              aria-label="Cancel download"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Remove from list */}
          <button
            onClick={() => removeJob(job.id)}
            className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors light:hover:bg-slate-100"
            title="Remove from queue"
            aria-label="Remove from queue"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
