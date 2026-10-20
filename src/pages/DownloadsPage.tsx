import * as React from 'react'
import { Download, Sparkles } from 'lucide-react'
import { JobCard } from '@/features/downloads/JobCard'
import { PlaylistCard } from '@/features/downloads/PlaylistCard'
import { QueueFilterToolbar } from '@/features/downloads/QueueFilterToolbar'
import { BulkActionBar } from '@/features/downloads/BulkActionBar'
import { EmptyState } from '@/components/common/EmptyState'
import { useDownloadStore } from '@/state/download-store'
import { useUIStore } from '@/state/ui-store'

export const DownloadsPage: React.FC = () => {
  const jobs = useDownloadStore((state) => state.jobs)
  const playlists = useDownloadStore((state) => state.playlists)
  const statusFilter = useDownloadStore((state) => state.statusFilter)
  const mediaTypeFilter = useDownloadStore((state) => state.mediaTypeFilter)
  const sortBy = useDownloadStore((state) => state.sortBy)
  const sortDirection = useDownloadStore((state) => state.sortDirection)
  const globalSearch = useUIStore((state) => state.globalSearch)
  const setActiveTab = useUIStore((state) => state.setActiveTab)

  // Filter jobs based on user criteria
  const filteredJobs = React.useMemo(() => {
    let result = [...jobs]

    // Status filter
    if (statusFilter !== 'all') {
      result = result.filter((j) => j.status === statusFilter)
    }

    // Media type filter
    if (mediaTypeFilter !== 'all') {
      result = result.filter((j) => j.options.mediaType === mediaTypeFilter)
    }

    // Search query
    if (globalSearch.trim()) {
      const q = globalSearch.toLowerCase()
      result = result.filter(
        (j) =>
          j.metadata.title.toLowerCase().includes(q) ||
          j.metadata.author.toLowerCase().includes(q) ||
          j.url.toLowerCase().includes(q),
      )
    }

    // Sort
    result.sort((a, b) => {
      let cmp = 0
      if (sortBy === 'date') {
        cmp = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      } else if (sortBy === 'progress') {
        cmp = (b.progress.percent || 0) - (a.progress.percent || 0)
      } else if (sortBy === 'size') {
        cmp = (b.progress.totalBytes || 0) - (a.progress.totalBytes || 0)
      } else if (sortBy === 'title') {
        cmp = a.metadata.title.localeCompare(b.metadata.title)
      }
      return sortDirection === 'asc' ? -cmp : cmp
    })

    return result
  }, [jobs, statusFilter, mediaTypeFilter, globalSearch, sortBy, sortDirection])

  return (
    <div className="space-y-5">
      {/* Search, Filter & Sort Controls */}
      <QueueFilterToolbar />

      {/* Bulk actions */}
      <BulkActionBar />

      {/* Playlists section (if on all or downloading/queued) */}
      {(statusFilter === 'all' || statusFilter === 'downloading') && playlists.length > 0 && (
        <div className="space-y-4 pt-2">
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider font-mono">
            Active Playlists ({playlists.length})
          </h3>
          <div className="space-y-4">
            {playlists.map((pl) => (
              <PlaylistCard key={pl.id} playlist={pl} />
            ))}
          </div>
        </div>
      )}

      {/* Job Cards Stream */}
      <div className="space-y-3">
        {filteredJobs.length > 0 ? (
          filteredJobs.map((job) => <JobCard key={job.id} job={job} />)
        ) : (
          <EmptyState
            icon={<Download className="w-6 h-6 text-slate-500" />}
            title="No Downloads Matching Filter"
            description={
              jobs.length === 0
                ? 'Your download queue is empty. Submit a URL on the Dashboard to start downloading.'
                : 'No downloads match your active status or search filters.'
            }
            actionLabel={jobs.length === 0 ? 'Go to Dashboard' : undefined}
            onAction={jobs.length === 0 ? () => setActiveTab('dashboard') : undefined}
            actionIcon={<Sparkles className="w-3.5 h-3.5" />}
          />
        )}
      </div>
    </div>
  )
}
