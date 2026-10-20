import * as React from 'react'
import {
  Sliders,
  Folder,
  Film,
  Cpu,
  Globe,
  Bell,
  HardDrive,
  Wrench,
  RotateCcw,
  Info,
} from 'lucide-react'
import { useSettingsStore } from '@/state/settings-store'
import { useUIStore } from '@/state/ui-store'
import { services } from '@/services/service-container'
import { Button } from '@/components/common/Button'
import { cn } from '@/utils/cn'
import type { MediaFormat, QualityPreset } from '@/domain/models/download-job'
import type { CollisionPolicy } from '@/domain/models/download-options'

export const SettingsView: React.FC = () => {
  const settings = useSettingsStore((state) => state.settings)
  const updateSettings = useSettingsStore((state) => state.updateSettings)
  const resetDefaults = useSettingsStore((state) => state.resetDefaults)
  const setLogModalOpen = useUIStore((state) => state.setLogModalOpen)
  const addToast = useUIStore((state) => state.addToast)

  const [activeSection, setActiveSection] = React.useState<
    'general' | 'downloads' | 'media' | 'performance' | 'network' | 'notifications' | 'storage' | 'advanced'
  >('general')

  const [isBrowsingFolder, setIsBrowsingFolder] = React.useState(false)

  const handleFolderBrowse = async () => {
    setIsBrowsingFolder(true)
    try {
      const selected = await services.fsService.selectDirectory(settings.downloads.defaultFolder)
      if (selected) {
        await updateSettings((prev) => ({
          ...prev,
          downloads: {
            ...prev.downloads,
            defaultFolder: selected,
          },
        }))
        addToast({
          title: 'Folder Updated',
          description: selected,
          type: 'success',
        })
      }
    } finally {
      setIsBrowsingFolder(false)
    }
  }

  const handleResetDefaults = async () => {
    if (confirm('Are you sure you want to reset all settings to defaults?')) {
      await resetDefaults()
      addToast({
        title: 'Settings Reset',
        description: 'All preferences have been restored to initial defaults.',
        type: 'info',
      })
    }
  }

  const sections = [
    { id: 'general', label: 'General', icon: <Sliders className="w-4 h-4" /> },
    { id: 'downloads', label: 'Downloads', icon: <Folder className="w-4 h-4" /> },
    { id: 'media', label: 'Media & Formats', icon: <Film className="w-4 h-4" /> },
    { id: 'performance', label: 'Performance', icon: <Cpu className="w-4 h-4" /> },
    { id: 'network', label: 'Network & Retries', icon: <Globe className="w-4 h-4" /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" /> },
    { id: 'storage', label: 'Storage & Cleanup', icon: <HardDrive className="w-4 h-4" /> },
    { id: 'advanced', label: 'Advanced & Debug', icon: <Wrench className="w-4 h-4" /> },
  ] as const

  return (
    <div className="space-y-6">
      {/* Top Banner explaining backend status */}
      <div className="flex items-center justify-between p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-300 light:bg-white light:border-slate-200 light:text-slate-700">
        <div className="flex items-center gap-2.5">
          <Info className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>
            Settings are persistently saved to client storage. Options labeled with{' '}
            <span className="font-mono text-cyan-400 font-semibold">[Tauri Hook]</span> will bind to OS APIs once packaged in Tauri 2.
          </span>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleResetDefaults}
          leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
        >
          Reset Defaults
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* Navigation Sidebar */}
        <div className="md:col-span-1 space-y-1">
          {sections.map((sec) => (
            <button
              key={sec.id}
              onClick={() => setActiveSection(sec.id)}
              className={cn(
                'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors text-left',
                activeSection === sec.id
                  ? 'bg-cyan-950/60 text-cyan-400 border border-cyan-800/60 font-semibold light:bg-cyan-50 light:text-cyan-800 light:border-cyan-300'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/50 light:text-slate-600 light:hover:bg-slate-100',
              )}
            >
              {sec.icon}
              <span>{sec.label}</span>
            </button>
          ))}
        </div>

        {/* Section Content Pane */}
        <div className="md:col-span-3 rounded-2xl bg-slate-900/60 border border-slate-800 p-6 space-y-6 backdrop-blur-sm light:bg-white light:border-slate-200">
          {/* GENERAL */}
          {activeSection === 'general' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
                  General Preferences
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Appearance, language, and desktop application behavior
                </p>
              </div>

              {/* Theme Selection */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  Interface Theme
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {(['dark', 'light', 'system'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() =>
                        updateSettings((prev) => ({
                          ...prev,
                          general: { ...prev.general, theme: t },
                        }))
                      }
                      className={cn(
                        'flex flex-col items-center justify-center p-3.5 rounded-xl border text-xs capitalize font-medium transition-colors',
                        settings.general.theme === t
                          ? 'bg-cyan-950/60 border-cyan-500 text-cyan-300 light:bg-cyan-50 light:text-cyan-800'
                          : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:text-slate-200 light:bg-slate-50 light:border-slate-300',
                      )}
                    >
                      <span className="font-semibold">{t}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Language Placeholder */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700 flex items-center justify-between">
                  <span>Language</span>
                  <span className="text-[10px] text-slate-500 font-mono">[i18n Placeholder]</span>
                </label>
                <select
                  value={settings.general.language}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      general: { ...prev.general, language: e.target.value },
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-700/80 text-xs text-slate-200 light:bg-white light:border-slate-300 light:text-slate-800"
                >
                  <option value="en">English (US)</option>
                  <option value="es">Español</option>
                  <option value="de">Deutsch</option>
                  <option value="ja">日本語</option>
                </select>
              </div>

              {/* Startup behavior placeholders */}
              <div className="space-y-3 pt-2 border-t border-slate-800 light:border-slate-200">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  Startup Behavior <span className="text-[10px] text-slate-500 font-mono">[Tauri Hook]</span>
                </label>

                <div className="space-y-2">
                  <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/40 border border-slate-800/80 cursor-pointer light:bg-slate-50 light:border-slate-200">
                    <input
                      type="checkbox"
                      checked={settings.general.autostart}
                      onChange={(e) =>
                        updateSettings((prev) => ({
                          ...prev,
                          general: { ...prev.general, autostart: e.target.checked },
                        }))
                      }
                      className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500"
                    />
                    <div className="text-xs">
                      <span className="font-medium text-slate-200 light:text-slate-800">
                        Launch automatically at operating system startup
                      </span>
                      <p className="text-[11px] text-slate-400">
                        Starts the application minimized in the system tray
                      </p>
                    </div>
                  </label>

                  <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/40 border border-slate-800/80 cursor-pointer light:bg-slate-50 light:border-slate-200">
                    <input
                      type="checkbox"
                      checked={settings.general.startMinimized}
                      onChange={(e) =>
                        updateSettings((prev) => ({
                          ...prev,
                          general: { ...prev.general, startMinimized: e.target.checked },
                        }))
                      }
                      className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500"
                    />
                    <div className="text-xs">
                      <span className="font-medium text-slate-200 light:text-slate-800">
                        Start Minimized to System Tray
                      </span>
                      <p className="text-[11px] text-slate-400">
                        Keep window hidden until activated from tray icon
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* DOWNLOADS */}
          {activeSection === 'downloads' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
                  Download Configuration
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Output path, file naming conventions, and file collision handling
                </p>
              </div>

              {/* Default Folder */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  Default Download Directory
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={settings.downloads.defaultFolder}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        downloads: { ...prev.downloads, defaultFolder: e.target.value },
                      }))
                    }
                    className="flex-1 h-10 px-3.5 rounded-lg bg-slate-950 border border-slate-700/80 text-xs font-mono text-slate-200 light:bg-white light:border-slate-300 light:text-slate-800"
                  />
                  <Button
                    variant="outline"
                    size="md"
                    isLoading={isBrowsingFolder}
                    onClick={handleFolderBrowse}
                  >
                    Browse...
                  </Button>
                </div>
              </div>

              {/* Filename Template */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  Filename Template
                </label>
                <input
                  type="text"
                  value={settings.downloads.filenameTemplate}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      downloads: { ...prev.downloads, filenameTemplate: e.target.value },
                    }))
                  }
                  className="w-full h-10 px-3.5 rounded-lg bg-slate-950 border border-slate-700/80 text-xs font-mono text-slate-200 light:bg-white light:border-slate-300 light:text-slate-800"
                />
                <p className="text-[11px] text-slate-400">
                  Available tags: <code className="text-cyan-400">&#123;title&#125;</code>, <code className="text-cyan-400">&#123;id&#125;</code>, <code className="text-cyan-400">&#123;quality&#125;</code>, <code className="text-cyan-400">&#123;author&#125;</code>, <code className="text-cyan-400">&#123;ext&#125;</code>
                </p>
              </div>

              {/* Collision Behavior */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  File Collision Behavior
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'rename', label: 'Auto-Rename (video_1.mp4)' },
                      { id: 'overwrite', label: 'Overwrite existing' },
                      { id: 'skip', label: 'Skip if exists' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() =>
                        updateSettings((prev) => ({
                          ...prev,
                          downloads: { ...prev.downloads, collisionBehavior: opt.id as CollisionPolicy },
                        }))
                      }
                      className={cn(
                        'p-3 rounded-xl border text-xs font-medium text-center transition-colors',
                        settings.downloads.collisionBehavior === opt.id
                          ? 'bg-cyan-950/60 border-cyan-500 text-cyan-300 light:bg-cyan-50 light:text-cyan-800'
                          : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:text-slate-200 light:bg-slate-50 light:border-slate-300',
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Auto start toggle */}
              <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/40 border border-slate-800/80 cursor-pointer light:bg-slate-50 light:border-slate-200">
                <input
                  type="checkbox"
                  checked={settings.downloads.autoStartDownloads}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      downloads: { ...prev.downloads, autoStartDownloads: e.target.checked },
                    }))
                  }
                  className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500"
                />
                <div className="text-xs">
                  <span className="font-medium text-slate-200 light:text-slate-800">
                    Immediately Start Queued Downloads
                  </span>
                  <p className="text-[11px] text-slate-400">
                    Begin transferring immediately when jobs are added without requiring manual start
                  </p>
                </div>
              </label>
            </div>
          )}

          {/* MEDIA */}
          {activeSection === 'media' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
                  Media & Format Defaults
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Default stream resolution, audio bitrates, and subtitle extraction rules
                </p>
              </div>

              {/* Default Quality */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  Default Quality Preset
                </label>
                <select
                  value={settings.media.defaultQuality}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      media: { ...prev.media, defaultQuality: e.target.value as QualityPreset },
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-700/80 text-xs text-slate-200 light:bg-white light:border-slate-300 light:text-slate-800"
                >
                  <option value="best">Best Available (Highest)</option>
                  <option value="2160p">4K Ultra HD (2160p)</option>
                  <option value="1440p">2K Quad HD (1440p)</option>
                  <option value="1080p">Full HD (1080p)</option>
                  <option value="720p">High Definition (720p)</option>
                  <option value="480p">Standard (480p)</option>
                  <option value="320kbps">Audio Extreme (320 kbps)</option>
                </select>
              </div>

              {/* Default Format */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  Default Container Format
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(['mp4', 'mkv', 'webm', 'mp3', 'm4a', 'flac', 'opus'] as MediaFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      onClick={() =>
                        updateSettings((prev) => ({
                          ...prev,
                          media: { ...prev.media, defaultFormat: fmt },
                        }))
                      }
                      className={cn(
                        'py-2 rounded-lg border text-xs uppercase font-mono transition-colors font-semibold',
                        settings.media.defaultFormat === fmt
                          ? 'bg-cyan-950/60 border-cyan-500 text-cyan-300 light:bg-cyan-50 light:text-cyan-800'
                          : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:text-slate-200 light:bg-slate-50 light:border-slate-300',
                      )}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Subtitles Preference */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  Subtitles Preference
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'none', label: 'Do not extract' },
                      { id: 'embed', label: 'Embed in container' },
                      { id: 'srt', label: 'Save separate .srt' },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      onClick={() =>
                        updateSettings((prev) => ({
                          ...prev,
                          media: { ...prev.media, subtitlesPreference: sub.id },
                        }))
                      }
                      className={cn(
                        'p-2.5 rounded-xl border text-xs font-medium text-center transition-colors',
                        settings.media.subtitlesPreference === sub.id
                          ? 'bg-cyan-950/60 border-cyan-500 text-cyan-300 light:bg-cyan-50 light:text-cyan-800'
                          : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:text-slate-200 light:bg-slate-50 light:border-slate-300',
                      )}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* PERFORMANCE */}
          {activeSection === 'performance' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
                  Performance & Concurrency
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Tune simultaneous downloads, chunk connection counts, and bandwidth limits
                </p>
              </div>

              {/* Max Simultaneous Jobs */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <label className="font-semibold text-slate-300 light:text-slate-700">
                    Maximum Simultaneous Downloads
                  </label>
                  <span className="font-mono font-bold text-cyan-400">
                    {settings.performance.maxSimultaneousJobs} jobs
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="10"
                  step="1"
                  value={settings.performance.maxSimultaneousJobs}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      performance: {
                        ...prev.performance,
                        maxSimultaneousJobs: parseInt(e.target.value, 10),
                      },
                    }))
                  }
                  className="w-full accent-cyan-500"
                />
                <p className="text-[11px] text-slate-500">
                  Higher concurrency requires greater system memory and disk I/O throughput
                </p>
              </div>

              {/* Connections per job */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <label className="font-semibold text-slate-300 light:text-slate-700">
                    Parallel Connections Per Job
                  </label>
                  <span className="font-mono font-bold text-cyan-400">
                    {settings.performance.perJobConnections} streams
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="16"
                  step="1"
                  value={settings.performance.perJobConnections}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      performance: {
                        ...prev.performance,
                        perJobConnections: parseInt(e.target.value, 10),
                      },
                    }))
                  }
                  className="w-full accent-cyan-500"
                />
              </div>

              {/* Bandwidth Cap */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700 flex items-center justify-between">
                  <span>Bandwidth Cap (KB/s)</span>
                  <span className="text-[11px] font-mono text-cyan-400">
                    {settings.performance.bandwidthCapKbps === 0
                      ? 'Unlimited'
                      : `${settings.performance.bandwidthCapKbps} KB/s`}
                  </span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  placeholder="0 for unlimited"
                  value={settings.performance.bandwidthCapKbps}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      performance: {
                        ...prev.performance,
                        bandwidthCapKbps: Math.max(0, parseInt(e.target.value, 10) || 0),
                      },
                    }))
                  }
                  className="w-full h-10 px-3.5 rounded-lg bg-slate-950 border border-slate-700/80 text-xs font-mono text-slate-200 light:bg-white light:border-slate-300 light:text-slate-800"
                />
              </div>
            </div>
          )}

          {/* NETWORK */}
          {activeSection === 'network' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
                  Network & Resiliency
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Connection timeouts, failure retry policies, and backoff algorithms
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                    HTTP Request Timeout (seconds)
                  </label>
                  <input
                    type="number"
                    min="5"
                    max="300"
                    value={settings.network.timeoutSeconds}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        network: {
                          ...prev.network,
                          timeoutSeconds: parseInt(e.target.value, 10) || 30,
                        },
                      }))
                    }
                    className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-700/80 text-xs font-mono text-slate-200 light:bg-white light:border-slate-300 light:text-slate-800"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                    Auto Retry Count
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    value={settings.network.retryCount}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        network: {
                          ...prev.network,
                          retryCount: parseInt(e.target.value, 10) || 0,
                        },
                      }))
                    }
                    className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-700/80 text-xs font-mono text-slate-200 light:bg-white light:border-slate-300 light:text-slate-800"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  Retry Backoff Algorithm
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['exponential', 'linear', 'none'] as const).map((bo) => (
                    <button
                      key={bo}
                      onClick={() =>
                        updateSettings((prev) => ({
                          ...prev,
                          network: { ...prev.network, retryBackoff: bo },
                        }))
                      }
                      className={cn(
                        'p-2.5 rounded-xl border text-xs capitalize font-medium text-center transition-colors',
                        settings.network.retryBackoff === bo
                          ? 'bg-cyan-950/60 border-cyan-500 text-cyan-300 light:bg-cyan-50 light:text-cyan-800'
                          : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:text-slate-200 light:bg-slate-50 light:border-slate-300',
                      )}
                    >
                      {bo}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* NOTIFICATIONS */}
          {activeSection === 'notifications' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
                  Notification Center
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Manage download completion alerts and operating system toast hooks
                </p>
              </div>

              <div className="space-y-3">
                <label className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/80 cursor-pointer light:bg-slate-50 light:border-slate-200">
                  <input
                    type="checkbox"
                    checked={settings.notifications.notifyOnCompletion}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        notifications: { ...prev.notifications, notifyOnCompletion: e.target.checked },
                      }))
                    }
                    className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500"
                  />
                  <div className="text-xs">
                    <span className="font-medium text-slate-200 light:text-slate-800">
                      Notify on Job Completion
                    </span>
                    <p className="text-[11px] text-slate-400">
                      Show system notification when a video or playlist completes
                    </p>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/80 cursor-pointer light:bg-slate-50 light:border-slate-200">
                  <input
                    type="checkbox"
                    checked={settings.notifications.notifyOnFailure}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        notifications: { ...prev.notifications, notifyOnFailure: e.target.checked },
                      }))
                    }
                    className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500"
                  />
                  <div className="text-xs">
                    <span className="font-medium text-slate-200 light:text-slate-800">
                      Notify on Job Failure
                    </span>
                    <p className="text-[11px] text-slate-400">
                      Alert immediately if a network error or format merge fails
                    </p>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/80 cursor-pointer light:bg-slate-50 light:border-slate-200">
                  <input
                    type="checkbox"
                    checked={settings.notifications.soundEnabled}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        notifications: { ...prev.notifications, soundEnabled: e.target.checked },
                      }))
                    }
                    className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500"
                  />
                  <div className="text-xs">
                    <span className="font-medium text-slate-200 light:text-slate-800">
                      Play Completion Audio Chime
                    </span>
                    <p className="text-[11px] text-slate-400">
                      Play subtle audible chime on queue completion
                    </p>
                  </div>
                </label>
              </div>
            </div>
          )}

          {/* STORAGE */}
          {activeSection === 'storage' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
                  Storage & Maintenance
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Automated queue pruning, history retention, and disk usage
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  Auto-Clear Finished Jobs Older Than (days)
                </label>
                <input
                  type="number"
                  min="0"
                  max="365"
                  value={settings.storage.autoClearCompletedDays}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      storage: {
                        ...prev.storage,
                        autoClearCompletedDays: parseInt(e.target.value, 10) || 0,
                      },
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-700/80 text-xs font-mono text-slate-200 light:bg-white light:border-slate-300 light:text-slate-800"
                />
                <p className="text-[11px] text-slate-500">
                  Set to 0 to keep history indefinitely
                </p>
              </div>

              <label className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/80 cursor-pointer light:bg-slate-50 light:border-slate-200">
                <input
                  type="checkbox"
                  checked={settings.storage.cleanQueueOnExit}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      storage: { ...prev.storage, cleanQueueOnExit: e.target.checked },
                    }))
                  }
                  className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500"
                />
                <div className="text-xs">
                  <span className="font-medium text-slate-200 light:text-slate-800">
                    Clean Active Queue on Application Exit
                  </span>
                  <p className="text-[11px] text-slate-400">
                    Automatically cancel and remove non-completed jobs when closing the app
                  </p>
                </div>
              </label>
            </div>
          )}

          {/* ADVANCED */}
          {activeSection === 'advanced' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 light:text-slate-900">
                  Advanced & Diagnostics
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Engine log inspection, mock adapter switches, and custom client signatures
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-950/40 border border-slate-800 light:bg-slate-50 light:border-slate-200">
                <div>
                  <h4 className="text-xs font-semibold text-slate-200 light:text-slate-800">
                    Engine Diagnostic Event Log
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Inspect stream events, speed samples, and network handshake logs
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setLogModalOpen(true)}>
                  Open Log Viewer
                </Button>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 light:text-slate-700">
                  User Agent Signature
                </label>
                <input
                  type="text"
                  value={settings.advanced.userAgent}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      advanced: { ...prev.advanced, userAgent: e.target.value },
                    }))
                  }
                  className="w-full h-10 px-3.5 rounded-lg bg-slate-950 border border-slate-700/80 text-xs font-mono text-slate-200 light:bg-white light:border-slate-300 light:text-slate-800"
                />
              </div>

              <label className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/80 cursor-pointer light:bg-slate-50 light:border-slate-200">
                <input
                  type="checkbox"
                  checked={settings.advanced.useMockAdapterInDev}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      advanced: { ...prev.advanced, useMockAdapterInDev: e.target.checked },
                    }))
                  }
                  className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500"
                />
                <div className="text-xs">
                  <span className="font-medium text-slate-200 light:text-slate-800">
                    Use Mock Adapter for Local Testing
                  </span>
                  <p className="text-[11px] text-slate-400">
                    Simulates media analysis without invoking external network requests
                  </p>
                </div>
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
