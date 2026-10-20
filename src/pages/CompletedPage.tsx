import * as React from 'react'
import {
  CheckCircle2,
  FolderOpen,
  Trash2,
} from 'lucide-react'
import { JobCard } from '@/features/downloads/JobCard'
import { EmptyState } from '@/components/common/EmptyState'
import { Button } from '@/components/common/Button'
import { useDownloadStore } from '@/state/download-store'
import { services } from '@/services/service-container'
import { formatBytes } from '@/utils/formatters'
import { useUIStore } from '@/state/ui-store'

export const CompletedPage: React.FC = () => {
  const jobs = useDownloadStore((state) => state.jobs)
  const clearCompleted = useDownloadStore((state) => state.clearCompleted)
  const setActiveTab = useUIStore((state) => state.setActiveTab)

  const [mediaFilter, setMediaFilter] = React.useState<'all' | 'video' | 'audio'>('all')

  const completedJobs = React.useMemo(() => {
    return jobs.filter((j) => {
      if (j.status !== 'completed') return false
      if (mediaFilter !== 'all' && j.options.mediaType !== mediaFilter) return false
      return true
    })
  }, [jobs, mediaFilter])

  const totalDownloadedBytes = React.useMemo(() => {
    return completedJobs.reduce((acc, j) => acc + (j.progress.downloadedBytes || 0), 0)
  }, [completedJobs])

  const handleOpenDefaultFolder = () => {
    services.fsService.openInFolder('Downloads/Media')
  }

  return (
    <div className="space-y-6">
      {/* Summary Header Card */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-slate-900/60 border border-slate-800 backdrop-blur-sm light:bg-white light:border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-100 light:text-slate-900">
              Completed Downloads History
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            <span className="font-mono font-bold text-emerald-400">
              {completedJobs.length} items
            </span>{' '}
            totaling{' '}
            <span className="font-mono font-bold text-cyan-400">
              {formatBytes(totalDownloadedBytes)}
            </span>{' '}
            of downloaded media.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleOpenDefaultFolder}
            leftIcon={<FolderOpen className="w-3.5 h-3.5 text-cyan-400" />}
          >
            Open Folder
          </Button>

          {completedJobs.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearCompleted}
              leftIcon={<Trash2 className="w-3.5 h-3.5 text-slate-400" />}
            >
              Clear History
            </Button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2 light:border-slate-200">
        {(['all', 'video', 'audio'] as const).map((filter) => (
          <button
            key={filter}
            onClick={() => setMediaFilter(filter)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
              mediaFilter === filter
                ? 'bg-slate-800 text-cyan-400 font-semibold light:bg-slate-200 light:text-cyan-700'
                : 'text-slate-400 hover:text-slate-200 light:text-slate-600'
            }`}
          >
            {filter === 'all' ? 'All Formats' : `${filter} only`}
          </button>
        ))}
      </div>

      {/* List of completed cards */}
      {completedJobs.length > 0 ? (
        <div className="space-y-3">
          {completedJobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<CheckCircle2 className="w-6 h-6 text-slate-500" />}
          title="No Completed Downloads Yet"
          description="Downloads that complete successfully will appear here with instant folder navigation."
          actionLabel="Go to Dashboard"
          onAction={() => setActiveTab('dashboard')}
        />
      )}
    </div>
  )
}
