import * as React from 'react'
import { Link2, Clipboard, Search, Sparkles, AlertCircle, PlayCircle, Layers } from 'lucide-react'
import { Button } from '@/components/common/Button'
import { classifyMediaUrl, MediaUrlSchema } from '@/utils/url-validator'
import { services } from '@/services/service-container'
import { useUIStore } from '@/state/ui-store'
import type { AnalysisResult } from '@/services/contracts/source-adapter'

interface AnalyzeFormProps {
  onAnalyzed: (result: AnalysisResult, rawUrl: string) => void
}

export const AnalyzeForm: React.FC<AnalyzeFormProps> = ({ onAnalyzed }) => {
  const [url, setUrl] = React.useState('')
  const [isAnalyzing, setIsAnalyzing] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const abortControllerRef = React.useRef<AbortController | null>(null)
  const addToast = useUIStore((state) => state.addToast)

  const classification = React.useMemo(() => classifyMediaUrl(url), [url])
  const identifiedAdapter = React.useMemo(() => {
    if (!url) return null
    return services.registry.findAdapterForUrl(url)
  }, [url])

  const handlePaste = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText()
        if (text) {
          setUrl(text.trim())
          setErrorMessage(null)
          addToast({
            title: 'URL Pasted',
            description: 'Link loaded from clipboard',
            type: 'info',
            durationMs: 2000,
          })
        }
      } else {
        const fallback = prompt('Paste media URL here:')
        if (fallback) {
          setUrl(fallback.trim())
          setErrorMessage(null)
        }
      }
    } catch {
      const fallback = prompt('Clipboard permission denied. Paste media URL manually:')
      if (fallback) {
        setUrl(fallback.trim())
        setErrorMessage(null)
      }
    }
  }

  const handleCancelAnalysis = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
      setIsAnalyzing(false)
      addToast({
        title: 'Analysis Canceled',
        description: 'URL inspection was aborted',
        type: 'info',
        durationMs: 2000,
      })
    }
  }

  const handleAnalyze = async (overrideUrl?: string) => {
    const targetUrl = (overrideUrl || url).trim()
    setErrorMessage(null)

    const validation = MediaUrlSchema.safeParse(targetUrl)
    if (!validation.success) {
      setErrorMessage(validation.error.issues[0]?.message || 'Please enter a valid media URL')
      return
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
    }
    const controller = new AbortController()
    abortControllerRef.current = controller

    setIsAnalyzing(true)

    try {
      const adapter = services.registry.getAdapterForUrl(targetUrl)
      const result = await adapter.analyze(targetUrl, controller.signal)

      onAnalyzed(result, targetUrl)
      addToast({
        title: 'Analysis Complete',
        description: `Inspected ${result.isPlaylist ? 'playlist' : 'video'} with ${adapter.name}`,
        type: 'success',
        durationMs: 3000,
      })
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        return
      }
      const msg = err instanceof Error ? err.message : 'Failed to analyze media URL'
      setErrorMessage(msg)
      addToast({
        title: 'Analysis Failed',
        description: msg,
        type: 'error',
      })
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null
        setIsAnalyzing(false)
      }
    }
  }

  const handleSampleSelect = (sampleUrl: string) => {
    setUrl(sampleUrl)
    setErrorMessage(null)
    handleAnalyze(sampleUrl)
  }


  return (
    <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-7 shadow-lg backdrop-blur-sm light:bg-white light:border-slate-200">
      <div className="flex flex-col gap-4">
        {/* Header Title & Mode Badge */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100 light:text-slate-900">
              New Media Download
            </h2>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-950/60 border border-cyan-800/40 text-[10px] text-cyan-400 font-mono">
            <span>
              {identifiedAdapter
                ? `${identifiedAdapter.name} (${identifiedAdapter.capabilities.canDownload ? 'Active Engine' : 'Metadata Only'})`
                : 'Multi-Provider Engine Ready'}
            </span>
          </div>
        </div>

        {/* Input & Action Bar */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="url"
              placeholder="Paste YouTube video/playlist, manifest, or direct media URL..."
              value={url}
              onChange={(e) => {
                setUrl(e.target.value)
                if (errorMessage) setErrorMessage(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAnalyze()
              }}
              className="w-full h-11 pl-10 pr-24 rounded-xl bg-slate-950/70 border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 light:bg-slate-50 light:border-slate-300 light:text-slate-900"
            />
            {/* Quick Paste Button inside input */}
            <button
              type="button"
              onClick={handlePaste}
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-400 hover:text-cyan-400 hover:bg-slate-800/80 transition-colors light:hover:bg-slate-200"
              title="Paste from clipboard"
            >
              <Clipboard className="w-3.5 h-3.5" />
              <span>Paste</span>
            </button>
          </div>

          {isAnalyzing ? (
            <Button
              size="lg"
              variant="outline"
              onClick={handleCancelAnalysis}
              className="sm:w-28 font-medium text-rose-400 border-rose-800/60 hover:bg-rose-950/40"
            >
              Cancel
            </Button>
          ) : (
            <Button
              size="lg"
              isLoading={isAnalyzing}
              onClick={() => handleAnalyze()}
              leftIcon={<Search className="w-4 h-4" />}
              className="sm:w-36 font-semibold"
            >
              Analyze URL
            </Button>
          )}
        </div>

        {/* Classification Indicator & Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          {/* Classification hint */}
          {url ? (
            <div className="flex items-center gap-1.5 text-slate-300 light:text-slate-700">
              {classification.isPlaylist ? (
                <>
                  <Layers className="w-3.5 h-3.5 text-indigo-400" />
                  <span className="font-medium text-indigo-300 light:text-indigo-600">
                    Playlist detected ({classification.provider === 'youtube' ? 'YouTube' : 'Generic'})
                  </span>
                </>
              ) : (
                <>
                  <PlayCircle className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="font-medium text-cyan-300 light:text-cyan-600">
                    Single Video detected ({classification.provider === 'youtube' ? 'YouTube' : 'Direct Link'})
                  </span>
                </>
              )}
            </div>
          ) : (
            <span className="text-slate-500 light:text-slate-400">
              Supports individual videos, YouTube shorts, and playlists
            </span>
          )}

          {/* Quick Demo Sample Chips */}
          <div className="flex items-center gap-1.5 ml-auto">
            <span className="text-[11px] text-slate-500">Quick Test:</span>
            <button
              type="button"
              onClick={() =>
                handleSampleSelect('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
              }
              className="px-2 py-0.5 rounded-md bg-slate-800/80 hover:bg-slate-700 text-[11px] text-slate-300 transition-colors light:bg-slate-200 light:text-slate-700"
            >
              Sample Video
            </button>
            <button
              type="button"
              onClick={() =>
                handleSampleSelect('https://www.youtube.com/playlist?list=PLmockSeries2026')
              }
              className="px-2 py-0.5 rounded-md bg-slate-800/80 hover:bg-slate-700 text-[11px] text-slate-300 transition-colors light:bg-slate-200 light:text-slate-700"
            >
              Sample Playlist
            </button>
          </div>
        </div>

        {/* Error message */}
        {errorMessage && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-950/50 border border-rose-800/60 text-xs text-rose-300 light:bg-rose-50 light:border-rose-200 light:text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>
    </div>
  )
}
