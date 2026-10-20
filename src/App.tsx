import * as React from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { DashboardPage } from '@/pages/DashboardPage'
import { DownloadsPage } from '@/pages/DownloadsPage'
import { QueuePage } from '@/pages/QueuePage'
import { CompletedPage } from '@/pages/CompletedPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { AboutPage } from '@/pages/AboutPage'
import { useUIStore } from '@/state/ui-store'
import { useSettingsStore } from '@/state/settings-store'
import { useDownloadStore } from '@/state/download-store'

export function App() {
  const activeTab = useUIStore((state) => state.activeTab)
  const initSettings = useSettingsStore((state) => state.initSettings)
  const initQueue = useDownloadStore((state) => state.initQueue)

  React.useEffect(() => {
    initSettings()
    initQueue()
  }, [initSettings, initQueue])

  const renderActivePage = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardPage />
      case 'downloads':
        return <DownloadsPage />
      case 'queue':
        return <QueuePage />
      case 'completed':
        return <CompletedPage />
      case 'settings':
        return <SettingsPage />
      case 'about':
        return <AboutPage />
      default:
        return <DashboardPage />
    }
  }

  return (
    <ErrorBoundary fallbackTitle="MediaFlow failed to render view">
      <AppLayout>{renderActivePage()}</AppLayout>
    </ErrorBoundary>
  )
}

export default App
