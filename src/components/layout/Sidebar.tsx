import * as React from 'react'
import {
  LayoutDashboard,
  Download,
  ListOrdered,
  CheckCircle2,
  Settings,
  Info,
  ChevronLeft,
  ChevronRight,
  HardDriveDownload,
  Terminal,
} from 'lucide-react'
import { useUIStore, type NavigationTab } from '@/state/ui-store'
import { useDownloadStore } from '@/state/download-store'
import { Badge } from '@/components/common/Badge'
import { cn } from '@/utils/cn'

interface NavItem {
  id: NavigationTab
  label: string
  icon: React.ReactNode
  badge?: number
  badgeVariant?: 'default' | 'info' | 'success' | 'warning'
}

export const Sidebar: React.FC = () => {
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed)
  const toggleSidebar = useUIStore((state) => state.toggleSidebar)
  const activeTab = useUIStore((state) => state.activeTab)
  const setActiveTab = useUIStore((state) => state.setActiveTab)
  const setLogModalOpen = useUIStore((state) => state.setLogModalOpen)

  const jobs = useDownloadStore((state) => state.jobs)
  const downloadingCount = jobs.filter((j) => j.status === 'downloading').length
  const queuedCount = jobs.filter((j) => j.status === 'queued').length
  const completedCount = jobs.filter((j) => j.status === 'completed').length

  const navItems: NavItem[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'downloads',
      label: 'Downloads',
      icon: <Download className="w-4 h-4 shrink-0" />,
      badge: downloadingCount > 0 ? downloadingCount : undefined,
      badgeVariant: 'info',
    },
    {
      id: 'queue',
      label: 'Queue',
      icon: <ListOrdered className="w-4 h-4 shrink-0" />,
      badge: queuedCount > 0 ? queuedCount : undefined,
      badgeVariant: 'default',
    },
    {
      id: 'completed',
      label: 'Completed',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
      badge: completedCount > 0 ? completedCount : undefined,
      badgeVariant: 'success',
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'about',
      label: 'About',
      icon: <Info className="w-4 h-4 shrink-0" />,
    },
  ]

  return (
    <aside
      className={cn(
        'hidden md:flex flex-col border-r border-slate-800/80 bg-slate-950/70 backdrop-blur-md transition-all duration-300 relative select-none light:bg-slate-50 light:border-slate-200',
        sidebarCollapsed ? 'w-18' : 'w-64',
      )}
    >
      {/* Brand Logo & Title */}
      <div className="h-16 flex items-center px-4 border-b border-slate-800/80 justify-between light:border-slate-200">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-cyan-950/30 shrink-0">
            <HardDriveDownload className="w-5 h-5" />
          </div>
          {!sidebarCollapsed && (
            <div className="flex flex-col min-w-0">
              <span className="text-sm font-bold tracking-tight text-slate-100 truncate light:text-slate-900">
                MediaFlow
              </span>
              <span className="text-[10px] text-cyan-400 font-mono tracking-wider uppercase">
                Phase 1 Preview
              </span>
            </div>
          )}
        </div>

        {/* Collapse toggle */}
        <button
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="w-7 h-7 rounded-lg border border-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors light:border-slate-300 light:hover:bg-slate-200 light:hover:text-slate-900"
        >
          {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 px-2.5 py-4 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const isActive = activeTab === item.id
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              title={sidebarCollapsed ? item.label : undefined}
              className={cn(
                'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors relative group',
                isActive
                  ? 'bg-cyan-950/60 text-cyan-400 border border-cyan-800/50 light:bg-cyan-50 light:text-cyan-700 light:border-cyan-200'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/60 light:text-slate-600 light:hover:text-slate-900 light:hover:bg-slate-100',
                sidebarCollapsed && 'justify-center px-0',
              )}
            >
              <span
                className={cn(
                  'transition-colors',
                  isActive
                    ? 'text-cyan-400 light:text-cyan-600'
                    : 'text-slate-400 group-hover:text-slate-200 light:text-slate-500 light:group-hover:text-slate-900',
                )}
              >
                {item.icon}
              </span>

              {!sidebarCollapsed && (
                <>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.badge !== undefined && (
                    <Badge variant={item.badgeVariant || 'default'} size="sm">
                      {item.badge}
                    </Badge>
                  )}
                </>
              )}

              {/* Tooltip on collapsed */}
              {sidebarCollapsed && item.badge !== undefined && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-cyan-400" />
              )}
            </button>
          )
        })}
      </nav>

      {/* Bottom status / logs */}
      <div className="p-3 border-t border-slate-800/80 light:border-slate-200 space-y-2">
        <button
          onClick={() => setLogModalOpen(true)}
          className={cn(
            'w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-mono text-slate-400 hover:text-slate-200 hover:bg-slate-900 transition-colors light:hover:bg-slate-100 light:text-slate-600 light:hover:text-slate-900',
            sidebarCollapsed && 'justify-center px-0',
          )}
          title="Inspect Engine Event Logs"
        >
          <Terminal className="w-3.5 h-3.5 shrink-0" />
          {!sidebarCollapsed && <span className="truncate">Debug Logs</span>}
        </button>

        {!sidebarCollapsed && (
          <div className="px-2 py-1 rounded bg-slate-900/40 border border-slate-800 text-[10px] text-slate-500 font-mono light:bg-slate-100 light:border-slate-200 light:text-slate-500 text-center">
            Tauri 2 Ready Shell
          </div>
        )}
      </div>
    </aside>
  )
}
