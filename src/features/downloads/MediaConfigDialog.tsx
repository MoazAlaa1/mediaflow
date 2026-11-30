import * as React from 'react'
import {
  Download,
  Folder,
  Layers,
  Film,
  Music,
  Clock,
  Info,
  Check,
} from 'lucide-react'
import { Modal } from '@/components/common/Modal'
import { Button } from '@/components/common/Button'
import { Badge } from '@/components/common/Badge'
import type { AnalysisResult } from '@/services/contracts/source-adapter'
import { isPlaylistAnalysisResult } from '@/services/contracts/source-adapter'
import type { DownloadJob } from '@/domain/models/download-job'
import type { PlaylistJob } from '@/domain/models/playlist-job'
import {
  DEFAULT_DOWNLOAD_OPTIONS,
  type DownloadOptions,
  type MediaFormat,
  type QualityPreset,
} from '@/domain/models/download-options'
import { formatBytes, formatDuration } from '@/utils/formatters'
import { services } from '@/services/service-container'
import { useDownloadStore } from '@/state/download-store'
import { useSettingsStore } from '@/state/settings-store'
import { useUIStore } from '@/state/ui-store'
import { cn } from '@/utils/cn'

interface MediaConfigDialogProps {
  isOpen: boolean
  onClose: () => void
  analysisResult: AnalysisResult | null
  rawUrl: string
}

interface MediaConfigContentProps {
  isOpen: boolean
  onClose: () => void
  analysisResult: AnalysisResult
  rawUrl: string
}

const MediaConfigContent: React.FC<MediaConfigContentProps> = ({
  isOpen,
  onClose,
  analysisResult,
  rawUrl,
}) => {
  const defaultSettings = useSettingsStore((state) => state.settings)
  const addJob = useDownloadStore((state) => state.addJob)
  const addPlaylist = useDownloadStore((state) => state.addPlaylist)
  const setActiveTab = useUIStore((state) => state.setActiveTab)
  const addToast = useUIStore((state) => state.addToast)

  const [audioOnly, setAudioOnly] = React.useState(defaultSettings.media.audioOnly)
  const [format, setFormat] = React.useState<MediaFormat>(
    defaultSettings.media.defaultFormat || 'mp4',
  )
  const [quality, setQuality] = React.useState<QualityPreset>(
    defaultSettings.media.defaultQuality || '1080p',
  )
  const [embedSubtitles, setEmbedSubtitles] = React.useState(
    defaultSettings.media.subtitlesPreference !== 'none',
  )
  const [outputFolder, setOutputFolder] = React.useState(
    defaultSettings.downloads.defaultFolder || 'Downloads/Media',
  )
  const [isSelectingFolder, setIsSelectingFolder] = React.useState(false)

  const isPlaylist = isPlaylistAnalysisResult(analysisResult)

  const handleSelectFolder = async () => {
    setIsSelectingFolder(true)
    try {
      const selected = await services.fsService.selectDirectory(outputFolder)
      if (selected) {
        setOutputFolder(selected)
      }
    } finally {
      setIsSelectingFolder(false)
    }
  }

  const [isPolicySkipped, setIsPolicySkipped] = React.useState(false)

  const handleStartDownload = async (forceSkip?: boolean) => {
    const shouldSkipPolicy = forceSkip ?? isPolicySkipped
    const options: DownloadOptions = {
      ...DEFAULT_DOWNLOAD_OPTIONS,
      format,
      quality,
      mediaType: audioOnly ? 'audio' : 'video',
      outputFolder,
      embedSubtitles,
      audioOnly,
      skipPolicyRestriction: shouldSkipPolicy,
    }

    if (isPlaylist) {
      const playlistJob: PlaylistJob = {
        id: `pl-${Date.now().toString(36)}`,
        playlistUrl: rawUrl,
        title: analysisResult.title,
        author: analysisResult.author,
        itemCount: analysisResult.itemCount,
        items: analysisResult.items.map((it) => ({
          ...it,
          jobId: `job-${it.id}-${Date.now().toString(36)}`,
        })),
        status: 'queued',
        createdAt: new Date().toISOString(),
        options,
      }

      await addPlaylist(playlistJob)
      addToast({
        title: 'Playlist Queued',
        description: `Added "${analysisResult.title}" (${analysisResult.itemCount} items)`,
        type: 'success',
      })
    } else {
      const singleJob: DownloadJob = {
        id: `job-${Date.now().toString(36)}`,
        url: rawUrl,
        metadata: analysisResult,
        options,
        status: 'queued',
        progress: {
          percent: 0,
          downloadedBytes: 0,
          totalBytes:
            quality === '2160p'
              ? 840 * 1024 * 1024
              : quality === '1080p'
                ? 280 * 1024 * 1024
                : 140 * 1024 * 1024,
          speedBytesPerSec: 0,
          etaSeconds: null,
          currentStage: 'Pending in queue',
        },
        error: null,
        createdAt: new Date().toISOString(),
        startedAt: null,
        completedAt: null,
        outputPath: null,
        playlistId: null,
        playlistIndex: null,
      }

      await addJob(singleJob)
      addToast({
        title: 'Download Queued',
        description: analysisResult.title,
        type: 'success',
      })
    }

    onClose()
    setActiveTab('downloads')
  }

  const adapter = React.useMemo(() => {
    return services.registry.findAdapterForUrl(rawUrl)
  }, [rawUrl])

  const canDownload = adapter?.capabilities.canDownload ?? true
  const complianceNotice = adapter?.capabilities.complianceNotice
  const canActuallyDownload = canDownload || isPolicySkipped

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isPlaylist ? 'Configure Playlist Download' : 'Configure Media Download'}
      description="Choose your desired container format, stream quality, and destination directory"
      maxWidth="2xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            leftIcon={<Download className="w-4 h-4" />}
            onClick={() => {
              if (!canDownload && !isPolicySkipped) {
                setIsPolicySkipped(true)
                handleStartDownload(true)
              } else {
                handleStartDownload()
              }
            }}
          >
            {!canActuallyDownload
              ? isPlaylist
                ? `Skip Notice & Download Playlist (${analysisResult.itemCount} items)`
                : 'Skip Notice & Download'
              : isPlaylist
                ? `Download Playlist (${analysisResult.itemCount} items)`
                : 'Start Download'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Compliance or Status Notice */}
        {!canDownload && !isPolicySkipped ? (
          <div className="flex flex-col gap-2.5 p-3.5 rounded-xl bg-amber-950/40 border border-amber-800/60 text-xs text-amber-300 light:bg-amber-50 light:border-amber-200 light:text-amber-800">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
              <div>
                <strong className="font-semibold block mb-0.5 text-amber-200 light:text-amber-900">
                  Platform Policy Notice
                </strong>
                <span className="leading-relaxed">
                  {complianceNotice ||
                    'Direct unauthorized downloading of arbitrary YouTube video and playlist streams is restricted by YouTube Terms of Service and platform access controls. MediaFlow strictly does not bypass platform restrictions, ciphers, or DRM. Authorized access is restricted to user-owned content via official YouTube Studio / Google Takeout creator exports or official OAuth developer APIs.'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2.5 border-t border-amber-800/40 mt-1">
              <span className="text-[11px] text-amber-400/80 font-medium">
                Authorized Creator / Direct Mode Override
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsPolicySkipped(true)}
                className="text-xs bg-amber-900/50 border-amber-700/80 hover:bg-amber-800/80 text-amber-100 font-semibold"
              >
                Skip Notice & Enable Download
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-800/50 text-xs text-emerald-300 light:bg-emerald-50 light:border-emerald-200 light:text-emerald-800">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>
                <strong>{isPolicySkipped ? 'Policy Skipped (Direct Stream Active):' : 'Verified Media Source:'}</strong> Ready to start media transfer with high-speed range-resume support.
              </span>
            </div>
            {isPolicySkipped && (
              <button
                type="button"
                onClick={() => setIsPolicySkipped(false)}
                className="text-[11px] underline text-emerald-400/80 hover:text-emerald-300"
              >
                Restore restriction
              </button>
            )}
          </div>
        )}


        {/* Media Preview Card */}
        <div className="flex flex-col sm:flex-row gap-4 p-4 rounded-xl bg-slate-950/60 border border-slate-800 light:bg-slate-50 light:border-slate-200">
          <div className="relative w-full sm:w-44 h-28 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 shrink-0">
            <img
              src={
                isPlaylist
                  ? analysisResult.items[0]?.thumbnailUrl
                  : analysisResult.thumbnailUrl
              }
              alt={analysisResult.title}
              className="w-full h-full object-cover"
            />
            {isPlaylist ? (
              <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center gap-1.5 text-xs font-semibold text-white">
                <Layers className="w-4 h-4 text-cyan-400" />
                <span>{analysisResult.itemCount} Items</span>
              </div>
            ) : (
              <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white flex items-center gap-1">
                <Clock className="w-3 h-3 text-cyan-400" />
                <span>{formatDuration(analysisResult.durationSeconds)}</span>
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Badge variant={isPlaylist ? 'info' : 'default'} size="sm">
                  {isPlaylist ? 'Playlist' : 'Single Video'}
                </Badge>
                <span className="text-xs text-slate-400 truncate">
                  {analysisResult.author}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100 line-clamp-2 light:text-slate-900">
                {analysisResult.title}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-3 mt-3 text-xs text-slate-400">
              {isPlaylist ? (
                <span>Includes {analysisResult.itemCount} individual video streams</span>
              ) : (
                <>
                  <span>Duration: {formatDuration(analysisResult.durationSeconds)}</span>
                  <span>Est. Size: {formatBytes(280 * 1024 * 1024)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Media Type Toggle: Video vs Audio */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
            Media Extraction Mode
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setAudioOnly(false)
                setFormat('mp4')
                setQuality('1080p')
              }}
              className={cn(
                'flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-medium transition-colors',
                !audioOnly
                  ? 'bg-cyan-950/50 border-cyan-500 text-cyan-300 light:bg-cyan-50 light:text-cyan-800'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 light:bg-slate-100 light:border-slate-300',
              )}
            >
              <Film className="w-4 h-4" />
              <span>Video & Audio Stream</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAudioOnly(true)
                setFormat('mp3')
                setQuality('320kbps')
              }}
              className={cn(
                'flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-medium transition-colors',
                audioOnly
                  ? 'bg-cyan-950/50 border-cyan-500 text-cyan-300 light:bg-cyan-50 light:text-cyan-800'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 light:bg-slate-100 light:border-slate-300',
              )}
            >
              <Music className="w-4 h-4" />
              <span>Audio Only (Demux)</span>
            </button>
          </div>
        </div>

        {/* Quality & Container Format Selection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Quality Presets */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
              Quality Preset
            </label>
            <div className="space-y-1.5">
              {(!audioOnly
                ? [
                    { id: '2160p', label: '4K Ultra HD (2160p 60fps)', est: '~840 MB' },
                    { id: '1080p', label: 'Full HD (1080p 60fps)', est: '~280 MB' },
                    { id: '720p', label: 'High Definition (720p)', est: '~140 MB' },
                    { id: '480p', label: 'Standard (480p)', est: '~75 MB' },
                  ]
                : [
                    { id: '320kbps', label: 'Extreme Audio (320 kbps)', est: '~16 MB' },
                    { id: '256kbps', label: 'High Audio (256 kbps)', est: '~12 MB' },
                    { id: '128kbps', label: 'Standard Audio (128 kbps)', est: '~7 MB' },
                  ]
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setQuality(preset.id as QualityPreset)}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-colors',
                    quality === preset.id
                      ? 'bg-cyan-950/40 border-cyan-500/80 text-cyan-300 light:bg-cyan-50 light:text-cyan-800'
                      : 'bg-slate-900/40 border-slate-800 text-slate-300 hover:bg-slate-800 light:bg-white light:border-slate-200 light:text-slate-700',
                  )}
                >
                  <div className="flex items-center gap-2">
                    {quality === preset.id && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                    <span className="font-medium">{preset.label}</span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono">{preset.est}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Container Format & Extra Options */}
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                Container Format
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(!audioOnly
                  ? [
                      { id: 'mp4', label: 'MP4 (Universal)' },
                      { id: 'mkv', label: 'MKV (Matroska)' },
                      { id: 'webm', label: 'WebM' },
                    ]
                  : [
                      { id: 'mp3', label: 'MP3 (MPEG-1)' },
                      { id: 'm4a', label: 'M4A (AAC)' },
                      { id: 'flac', label: 'FLAC (Lossless)' },
                      { id: 'opus', label: 'Opus (Ogg)' },
                    ]
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setFormat(fmt.id as MediaFormat)}
                    className={cn(
                      'px-3 py-2 rounded-lg border text-xs font-medium text-center transition-colors uppercase tracking-wider',
                      format === fmt.id
                        ? 'bg-cyan-950/40 border-cyan-500 text-cyan-300 light:bg-cyan-50 light:text-cyan-800'
                        : 'bg-slate-900/40 border-slate-800 text-slate-400 hover:text-slate-200 light:bg-white light:border-slate-200',
                    )}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Subtitles Preference */}
            {!audioOnly && (
              <label className="flex items-center gap-2.5 p-3 rounded-lg bg-slate-900/40 border border-slate-800 cursor-pointer light:bg-white light:border-slate-200">
                <input
                  type="checkbox"
                  checked={embedSubtitles}
                  onChange={(e) => setEmbedSubtitles(e.target.checked)}
                  className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500"
                />
                <div className="text-xs">
                  <span className="font-medium text-slate-200 light:text-slate-800">
                    Embed Available Subtitles
                  </span>
                  <p className="text-[11px] text-slate-400">
                    Inject subtitle tracks directly into container
                  </p>
                </div>
              </label>
            )}
          </div>
        </div>

        {/* Destination Output Folder Placeholder */}
        <div className="space-y-1.5 pt-2 border-t border-slate-800/80 light:border-slate-200">
          <label className="text-xs font-semibold text-slate-300 light:text-slate-700 flex items-center justify-between">
            <span>Destination Folder</span>
            <span className="text-[10px] text-slate-400 font-mono">
              {services.fsService.isNative ? 'Native Tauri Bridge' : 'Local Folder (Browser Fallback)'}
            </span>
          </label>
          <div className="flex items-center gap-2">
            <div className="flex-1 relative flex items-center">
              <Folder className="w-4 h-4 text-cyan-400 shrink-0 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={outputFolder}
                onChange={(e) => setOutputFolder(e.target.value)}
                placeholder="Downloads/Media"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500 light:bg-slate-50 light:border-slate-300 light:text-slate-800"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              isLoading={isSelectingFolder}
              onClick={handleSelectFolder}
            >
              Browse...
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

export const MediaConfigDialog: React.FC<MediaConfigDialogProps> = (props) => {
  if (!props.isOpen || !props.analysisResult) return null
  return <MediaConfigContent {...props} analysisResult={props.analysisResult} />
}
