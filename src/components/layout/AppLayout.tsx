import * as React from 'react'
import { Sidebar } from './Sidebar'
import { TopToolbar } from './TopToolbar'
import { Header } from './Header'
import { MobileNav } from './MobileNav'
import { WifiOff } from 'lucide-react'
import { ToastContainer } from '@/components/common/ToastContainer'
import { Modal } from '@/components/common/Modal'
import { useUIStore } from '@/state/ui-store'
import { useDownloadStore } from '@/state/download-store'

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const logModalOpen = useUIStore((state) => state.logModalOpen)
  const setLogModalOpen = useUIStore((state) => state.setLogModalOpen)
  const shortcutsModalOpen = useUIStore((state) => state.shortcutsModalOpen)
  const setShortcutsModalOpen = useUIStore((state) => state.setShortcutsModalOpen)
  const pauseAll = useDownloadStore((state) => state.pauseAll)
  const isOnline = useDownloadStore((state) => state.isOnline)

  // Global keyboard shortcuts
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger shortcuts if user is typing in an input/textarea
      const target = e.target as HTMLElement
      const isInput =
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        const searchInput = document.querySelector('input[type="text"]') as HTMLInputElement
        if (searchInput) searchInput.focus()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        pauseAll()
      } else if (e.key === '?' && !isInput) {
        e.preventDefault()
        setShortcutsModalOpen(true)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [pauseAll, setShortcutsModalOpen])

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100 overflow-hidden light:bg-slate-50 light:text-slate-900">
      {/* Desktop Sidebar */}
      <Sidebar />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        {/* Mobile Header */}
        <Header />

        {/* Desktop Top Toolbar */}
        <div className="hidden md:block">
          <TopToolbar />
        </div>

        {/* Offline Status Warning Banner */}
        {!isOnline && (
          <div
            role="status"
            aria-live="polite"
            className="bg-amber-500/90 text-slate-950 font-medium text-xs px-4 py-2 flex items-center justify-center gap-2 shadow-sm transition-all"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>You are currently working offline. Active transfers will pause and resume when connection is restored.</span>
          </div>
        )}

        {/* Scrollable View Container */}
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 pb-24 md:pb-8">
          <div className="max-w-7xl mx-auto w-full">{children}</div>
        </main>

        {/* Mobile Bottom Navigation */}
        <MobileNav />
      </div>

      {/* Floating Notifications */}
      <ToastContainer />

      {/* Keyboard Shortcuts Modal */}
      <Modal
        isOpen={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
        title="Keyboard Shortcuts"
        description="Quick navigation and queue management keybindings"
      >
        <div className="space-y-3 text-xs">
          {[
            { keys: ['Ctrl', 'K'], desc: 'Focus global search input' },
            { keys: ['Ctrl', 'P'], desc: 'Pause all running downloads' },
            { keys: ['Ctrl', 'V'], desc: 'Paste media URL into analyzer' },
            { keys: ['?'], desc: 'Open keyboard shortcuts dialog' },
            { keys: ['Esc'], desc: 'Dismiss open dialogs or clear modals' },
          ].map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between py-2 border-b border-slate-800/80 light:border-slate-200"
            >
              <span className="text-slate-300 light:text-slate-700">{item.desc}</span>
              <div className="flex items-center gap-1">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-cyan-400 font-semibold text-[11px] light:bg-slate-200 light:border-slate-300 light:text-cyan-700"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>

      {/* Debug Logs Modal */}
      <Modal
        isOpen={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        title="Engine Diagnostic Logs"
        description="Real-time simulated download engine and transport event stream"
        maxWidth="2xl"
      >
        <div className="space-y-2">
          <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl font-mono text-[11px] text-slate-300 space-y-1.5 max-h-80 overflow-y-auto light:bg-slate-900 light:text-slate-200">
            <div className="text-cyan-400">[INFO] Phase 1 Engine initialized (Mock Provider active)</div>
            <div className="text-emerald-400">[READY] Concurrency pool configured with max jobs: 3</div>
            <div className="text-slate-400">[SYSTEM] LocalStorage repository synchronized</div>
            <div className="text-slate-400">[ADAPTER] MockSourceAdapter registered: canHandle YouTube & generic streams</div>
            <div className="text-amber-400">[TAURI] Checking native bridge: web fallback runtime active</div>
          </div>
          <p className="text-[11px] text-slate-400">
            Logs reflect internal state transitions and engine events. In Phase 2, this will stream live yt-dlp stdout/stderr.
          </p>
        </div>
      </Modal>
    </div>
  )
}
