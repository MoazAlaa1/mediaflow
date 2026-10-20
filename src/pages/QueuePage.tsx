import * as React from 'react'
import { ListOrdered, Play, Pause, Sparkles } from 'lucide-react'
import { JobCard } from '@/features/downloads/JobCard'
import { EmptyState } from '@/components/common/EmptyState'
import { Button } from '@/components/common/Button'
import { useDownloadStore } from '@/state/download-store'
import { useSettingsStore } from '@/state/settings-store'
import { useUIStore } from '@/state/ui-store'

export const QueuePage: React.FC = () => {
  const jobs = useDownloadStore((state) => state.jobs)
  const pauseAll = useDownloadStore((state) => state.pauseAll)
  const resumeAll = useDownloadStore((state) => state.resumeAll)
  const maxSimultaneous = useSettingsStore(
    (state) => state.settings.performance.maxSimultaneousJobs,
  )
  const setActiveTab = useUIStore((state) => state.setActiveTab)

  const activeJobs = jobs.filter((j) => j.status === 'downloading')
  const pendingJobs = jobs.filter((j) => j.status === 'queued' || j.status === 'paused')

  return (
    <div className="space-y-6">
      {/* Concurrency Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-slate-900/60 border border-slate-800 backdrop-blur-sm light:bg-white light:border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <ListOrdered className="w-5 h-5 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100 light:text-slate-900">
              Queue Concurrency Pool
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Slot allocation:{' '}
            <span className="font-mono font-bold text-cyan-400">
              {activeJobs.length} / {maxSimultaneous} slots active
            </span>
            . Pending items auto-start as soon as a slot is released.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeJobs.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={pauseAll}
              leftIcon={<Pause className="w-3.5 h-3.5 text-amber-400" />}
            >
              Pause Running
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={resumeAll}
              disabled={pendingJobs.length === 0}
              leftIcon={<Play className="w-3.5 h-3.5" />}
            >
              Start Next In Queue
            </Button>
          )}
        </div>
      </div>

      {/* Active Slots Section */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider font-mono">
          Currently Processing ({activeJobs.length})
        </h3>
        {activeJobs.length > 0 ? (
          <div className="space-y-3">
            {activeJobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-xl border border-dashed border-slate-800 text-center text-xs text-slate-500 light:border-slate-200">
            No active downloads currently consuming bandwidth.
          </div>
        )}
      </div>

      {/* Pending / Waiting Section */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider font-mono">
          Waiting in Queue ({pendingJobs.length})
        </h3>
        {pendingJobs.length > 0 ? (
          <div className="space-y-3">
            {pendingJobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<ListOrdered className="w-6 h-6 text-slate-500" />}
            title="Queue is Empty"
            description="All scheduled media downloads have completed or no items are waiting in the queue."
            actionLabel="Add Downloads"
            onAction={() => setActiveTab('dashboard')}
            actionIcon={<Sparkles className="w-3.5 h-3.5" />}
          />
        )}
      </div>
    </div>
  )
}
