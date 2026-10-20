import * as React from 'react'
import {
  Download,
  ArrowRight,
  HardDriveDownload,
  Sparkles,
} from 'lucide-react'
import { AnalyzeForm } from '@/features/downloads/AnalyzeForm'
import { MediaConfigDialog } from '@/features/downloads/MediaConfigDialog'
import { JobCard } from '@/features/downloads/JobCard'
import { PlaylistCard } from '@/features/downloads/PlaylistCard'
import { StorageSummaryCard } from '@/features/downloads/StorageSummaryCard'
import { EmptyState } from '@/components/common/EmptyState'
import { Button } from '@/components/common/Button'
import { useDownloadStore } from '@/state/download-store'
import { useUIStore } from '@/state/ui-store'
import type { AnalysisResult } from '@/services/contracts/source-adapter'

export const DashboardPage: React.FC = () => {
  const [analysisResult, setAnalysisResult] = React.useState<AnalysisResult | null>(null)
  const [analyzedUrl, setAnalyzedUrl] = React.useState('')
  const [isConfigOpen, setIsConfigOpen] = React.useState(false)

  const jobs = useDownloadStore((state) => state.jobs)
  const playlists = useDownloadStore((state) => state.playlists)
  const setActiveTab = useUIStore((state) => state.setActiveTab)

  const handleAnalyzed = (result: AnalysisResult, rawUrl: string) => {
    setAnalysisResult(result)
    setAnalyzedUrl(rawUrl)
    setIsConfigOpen(true)
  }

  const recentJobs = jobs.slice(0, 3)

  return (
    <div className="space-y-7">
      {/* Hero / Analyzer Section */}
      <AnalyzeForm onAnalyzed={handleAnalyzed} />

      {/* Storage and Activity Stats Cards */}
      <StorageSummaryCard />

      {/* Recent Downloads Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
              Recent Activity
            </h3>
          </div>

          {jobs.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setActiveTab('downloads')}
              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
              className="text-xs"
            >
              View All ({jobs.length})
            </Button>
          )}
        </div>

        {/* Playlists or Jobs list */}
        {playlists.length > 0 && (
          <div className="space-y-4">
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider font-mono">
              Active Playlists
            </h4>
            {playlists.slice(0, 1).map((pl) => (
              <PlaylistCard key={pl.id} playlist={pl} />
            ))}
          </div>
        )}

        {recentJobs.length > 0 ? (
          <div className="space-y-3">
            {recentJobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        ) : playlists.length === 0 ? (
          <EmptyState
            icon={<HardDriveDownload className="w-6 h-6 text-cyan-400" />}
            title="No Active Downloads"
            description="Paste a YouTube video or playlist URL above to inspect stream metadata and start downloading."
            actionLabel="Try Sample Video"
            onAction={() => {
              const input = document.querySelector('input[type="url"]') as HTMLInputElement
              if (input) {
                input.value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
                input.dispatchEvent(new Event('input', { bubbles: true }))
                input.focus()
              }
            }}
            actionIcon={<Sparkles className="w-3.5 h-3.5" />}
          />
        ) : null}
      </div>

      {/* Media Configuration Dialog */}
      <MediaConfigDialog
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        analysisResult={analysisResult}
        rawUrl={analyzedUrl}
      />
    </div>
  )
}
