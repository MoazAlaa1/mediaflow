import * as React from 'react'
import { Pause, Play, XOctagon, Trash2 } from 'lucide-react'
import { Button } from '@/components/common/Button'
import { useDownloadStore } from '@/state/download-store'

export const BulkActionBar: React.FC = () => {
  const jobs = useDownloadStore((state) => state.jobs)
  const pauseAll = useDownloadStore((state) => state.pauseAll)
  const resumeAll = useDownloadStore((state) => state.resumeAll)
  const cancelAll = useDownloadStore((state) => state.cancelAll)
  const clearCompleted = useDownloadStore((state) => state.clearCompleted)

  const activeCount = jobs.filter((j) => j.status === 'downloading').length
  const pausedCount = jobs.filter((j) => j.status === 'paused' || j.status === 'queued').length
  const completedCount = jobs.filter((j) => j.status === 'completed' || j.status === 'canceled').length
  const failedCount = jobs.filter((j) => j.status === 'failed').length
  const retryAllFailed = useDownloadStore((state) => state.retryAllFailed)

  if (jobs.length === 0) return null

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs light:bg-slate-50 light:border-slate-200">
      <div className="flex items-center gap-2 text-slate-400">
        <span className="font-semibold text-slate-200 light:text-slate-800">{jobs.length}</span>
        <span>total jobs in queue</span>
        {activeCount > 0 && (
          <span className="text-cyan-400 font-medium">({activeCount} running)</span>
        )}
        {failedCount > 0 && (
          <span className="text-rose-400 font-medium">({failedCount} failed)</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {failedCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={retryAllFailed}
            leftIcon={<Play className="w-3.5 h-3.5 text-rose-400" />}
            className="text-rose-400 border-rose-800/60 hover:bg-rose-950/30"
          >
            Retry Failed ({failedCount})
          </Button>
        )}

        <Button
          variant="outline"
          size="sm"
          onClick={pauseAll}
          disabled={activeCount === 0}
          leftIcon={<Pause className="w-3.5 h-3.5 text-amber-400" />}
        >
          Pause All
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={resumeAll}
          disabled={pausedCount === 0}
          leftIcon={<Play className="w-3.5 h-3.5 text-emerald-400" />}
        >
          Resume All
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={clearCompleted}
          disabled={completedCount === 0}
          leftIcon={<Trash2 className="w-3.5 h-3.5 text-slate-400" />}
        >
          Clear Finished
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={cancelAll}
          disabled={activeCount === 0 && pausedCount === 0}
          leftIcon={<XOctagon className="w-3.5 h-3.5 text-rose-400" />}
          className="text-rose-400 hover:text-rose-300 light:text-rose-600"
        >
          Cancel All
        </Button>
      </div>
    </div>
  )
}
