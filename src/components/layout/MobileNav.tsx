import * as React from 'react'
import {
  LayoutDashboard,
  Download,
  ListOrdered,
  CheckCircle2,
  Settings,
} from 'lucide-react'
import { useUIStore, type NavigationTab } from '@/state/ui-store'
import { useDownloadStore } from '@/state/download-store'
import { cn } from '@/utils/cn'

export const MobileNav: React.FC = () => {
  const activeTab = useUIStore((state) => state.activeTab)
  const setActiveTab = useUIStore((state) => state.setActiveTab)

  const jobs = useDownloadStore((state) => state.jobs)
  const downloadingCount = jobs.filter((j) => j.status === 'downloading').length

  const items: { id: NavigationTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    {
      id: 'dashboard',
      label: 'Home',
      icon: <LayoutDashboard className="w-5 h-5" />,
    },
    {
      id: 'downloads',
      label: 'Active',
      icon: <Download className="w-5 h-5" />,
      badge: downloadingCount > 0 ? downloadingCount : undefined,
    },
    {
      id: 'queue',
      label: 'Queue',
      icon: <ListOrdered className="w-5 h-5" />,
    },
    {
      id: 'completed',
      label: 'Done',
      icon: <CheckCircle2 className="w-5 h-5" />,
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-5 h-5" />,
    },
  ]

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 border-t border-slate-800/80 backdrop-blur-lg flex items-center justify-around h-16 px-2 select-none light:bg-white light:border-slate-200">
      {items.map((item) => {
        const isActive = activeTab === item.id
        return (
          <button
            key={item.id}
            onClick={() => setActiveTab(item.id)}
            className={cn(
              'flex flex-col items-center justify-center flex-1 h-full py-1 text-[11px] font-medium transition-colors relative',
              isActive
                ? 'text-cyan-400 light:text-cyan-600'
                : 'text-slate-400 hover:text-slate-200 light:text-slate-600',
            )}
          >
            <div className="relative">
              {item.icon}
              {item.badge !== undefined && (
                <span className="absolute -top-1 -right-2 px-1.5 py-0.2 bg-cyan-500 text-white text-[9px] font-bold rounded-full">
                  {item.badge}
                </span>
              )}
            </div>
            <span className="mt-1 leading-none">{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
