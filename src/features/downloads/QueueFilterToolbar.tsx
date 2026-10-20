import {
  ArrowUpDown,
  Search,
} from 'lucide-react'
import type { DownloadStatus } from '@/domain/models/download-job'
import { useDownloadStore, type SortField } from '@/state/download-store'
import { useUIStore } from '@/state/ui-store'
import { cn } from '@/utils/cn'

export const QueueFilterToolbar: React.FC = () => {
  const statusFilter = useDownloadStore((state) => state.statusFilter)
  const setStatusFilter = useDownloadStore((state) => state.setStatusFilter)
  const mediaTypeFilter = useDownloadStore((state) => state.mediaTypeFilter)
  const setMediaTypeFilter = useDownloadStore((state) => state.setMediaTypeFilter)
  const sortBy = useDownloadStore((state) => state.sortBy)
  const sortDirection = useDownloadStore((state) => state.sortDirection)
  const setSorting = useDownloadStore((state) => state.setSorting)

  const globalSearch = useUIStore((state) => state.globalSearch)
  const setGlobalSearch = useUIStore((state) => state.setGlobalSearch)

  const jobs = useDownloadStore((state) => state.jobs)

  const counts = {
    all: jobs.length,
    downloading: jobs.filter((j) => j.status === 'downloading').length,
    queued: jobs.filter((j) => j.status === 'queued').length,
    paused: jobs.filter((j) => j.status === 'paused').length,
    completed: jobs.filter((j) => j.status === 'completed').length,
    failed: jobs.filter((j) => j.status === 'failed').length,
  }

  const statusOptions: { id: 'all' | DownloadStatus; label: string; count: number }[] = [
    { id: 'all', label: 'All Jobs', count: counts.all },
    { id: 'downloading', label: 'Downloading', count: counts.downloading },
    { id: 'queued', label: 'Queued', count: counts.queued },
    { id: 'paused', label: 'Paused', count: counts.paused },
    { id: 'completed', label: 'Completed', count: counts.completed },
    { id: 'failed', label: 'Failed', count: counts.failed },
  ]

  const toggleSortDirection = () => {
    setSorting(sortBy, sortDirection === 'asc' ? 'desc' : 'asc')
  }

  return (
    <div className="flex flex-col gap-3 py-2">
      {/* Search and Sort controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search downloads by title or author..."
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-900 border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 light:bg-white light:border-slate-300 light:text-slate-900"
          />
        </div>

        {/* Filters: Media Type & Sorting */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          {/* Media Type Filter */}
          <div className="flex rounded-lg border border-slate-700/80 bg-slate-900 p-0.5 text-xs light:bg-white light:border-slate-300">
            {(['all', 'video', 'audio'] as const).map((type) => (
              <button
                key={type}
                onClick={() => setMediaTypeFilter(type)}
                className={cn(
                  'px-2.5 py-1 rounded-md capitalize font-medium transition-colors',
                  mediaTypeFilter === type
                    ? 'bg-slate-800 text-cyan-400 font-semibold shadow-xs light:bg-slate-200 light:text-cyan-700'
                    : 'text-slate-400 hover:text-slate-200 light:text-slate-600',
                )}
              >
                {type}
              </button>
            ))}
          </div>

          {/* Sort By Dropdown */}
          <div className="flex items-center gap-1">
            <select
              value={sortBy}
              onChange={(e) => setSorting(e.target.value as SortField, sortDirection)}
              className="h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-500 light:bg-white light:border-slate-300 light:text-slate-800"
            >
              <option value="date">Sort by Date</option>
              <option value="progress">Sort by Progress</option>
              <option value="size">Sort by Size</option>
              <option value="title">Sort by Title</option>
            </select>

            <button
              onClick={toggleSortDirection}
              className="h-9 w-9 flex items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors light:bg-white light:border-slate-300 light:hover:bg-slate-100"
              title={`Sorting ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Status Chips Row */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
        {statusOptions.map((opt) => {
          const isSelected = statusFilter === opt.id
          return (
            <button
              key={opt.id}
              onClick={() => setStatusFilter(opt.id)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium whitespace-nowrap transition-colors shrink-0',
                isSelected
                  ? 'bg-cyan-950/60 border-cyan-500/80 text-cyan-400 light:bg-cyan-50 light:border-cyan-300 light:text-cyan-800'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 light:bg-white light:border-slate-200 light:text-slate-600',
              )}
            >
              <span>{opt.label}</span>
              <span
                className={cn(
                  'px-1.5 py-0.2 rounded-full text-[10px] font-mono',
                  isSelected
                    ? 'bg-cyan-900/80 text-cyan-200'
                    : 'bg-slate-800 text-slate-400 light:bg-slate-100 light:text-slate-600',
                )}
              >
                {opt.count}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
