import * as React from 'react'
import { HardDrive, Activity } from 'lucide-react'
import { useDownloadStore } from '@/state/download-store'
import { services } from '@/services/service-container'
import type { StorageStats } from '@/services/contracts/filesystem-service'
import { formatBytes } from '@/utils/formatters'
import { ProgressBar } from '@/components/common/ProgressBar'

export const StorageSummaryCard: React.FC = () => {
  const jobs = useDownloadStore((state) => state.jobs)
  const [stats, setStats] = React.useState<StorageStats>({
    totalBytes: 512 * 1024 * 1024 * 1024,
    freeBytes: 232 * 1024 * 1024 * 1024,
    usedBytes: 280 * 1024 * 1024 * 1024,
    mountLabel: 'Local Disk C: (Simulated)',
  })

  React.useEffect(() => {
    services.fsService.checkStorageStats().then(setStats)
  }, [])

  const runningCount = jobs.filter((j) => j.status === 'downloading').length
  const queuedCount = jobs.filter((j) => j.status === 'queued').length
  const completedCount = jobs.filter((j) => j.status === 'completed').length

  const usedPercent = stats.totalBytes > 0
    ? Math.round((stats.usedBytes / stats.totalBytes) * 100)
    : 0

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Queue Summary Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 backdrop-blur-sm light:bg-white light:border-slate-200">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
              Queue Activity
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-400">{jobs.length} total jobs</span>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-xl bg-slate-950/50 border border-slate-800/80 light:bg-slate-50 light:border-slate-200">
            <span className="text-xl font-bold text-cyan-400 font-mono">{runningCount}</span>
            <p className="text-[11px] text-slate-400 mt-0.5">Active</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/50 border border-slate-800/80 light:bg-slate-50 light:border-slate-200">
            <span className="text-xl font-bold text-amber-400 font-mono">{queuedCount}</span>
            <p className="text-[11px] text-slate-400 mt-0.5">Queued</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/50 border border-slate-800/80 light:bg-slate-50 light:border-slate-200">
            <span className="text-xl font-bold text-emerald-400 font-mono">{completedCount}</span>
            <p className="text-[11px] text-slate-400 mt-0.5">Finished</p>
          </div>
        </div>
      </div>

      {/* Storage Summary Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 backdrop-blur-sm light:bg-white light:border-slate-200">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
              Disk Storage
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-400 truncate max-w-[150px]">
            {stats.mountLabel}
          </span>
        </div>

        <div className="space-y-2 mt-3">
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-400">
              {formatBytes(stats.usedBytes)} used of {formatBytes(stats.totalBytes)}
            </span>
            <span className="font-mono font-semibold text-slate-200 light:text-slate-800">
              {usedPercent}%
            </span>
          </div>

          <ProgressBar percent={usedPercent} size="sm" variant="cyan" />

          <div className="flex justify-between items-center text-[11px] text-slate-400 pt-1">
            <span className="text-emerald-400 font-mono">
              {formatBytes(stats.freeBytes)} free space available
            </span>
            <span className="text-slate-500 font-mono">
              {services.fsService.isNative ? 'Native Drive' : 'Storage Placeholder'}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
