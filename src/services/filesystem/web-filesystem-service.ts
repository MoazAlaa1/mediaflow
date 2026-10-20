import type { FileSystemService, StorageStats } from '../contracts/filesystem-service'

export class WebFileSystemService implements FileSystemService {
  public readonly isNative: boolean

  constructor() {
    // Detect Tauri runtime presence
    this.isNative = typeof window !== 'undefined' && Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  }

  public async selectDirectory(_initialPath?: string): Promise<string | null> {
    if (this.isNative) {
      try {
        // Dynamic import of Tauri dialog plugin when running inside Tauri 2
        const { open } = await import('@tauri-apps/plugin-dialog')
        const selected = await open({
          directory: true,
          multiple: false,
          title: 'Select Media Download Folder',
        })
        return typeof selected === 'string' ? selected : null
      } catch (err) {
        console.warn('Tauri dialog plugin not available, falling back to prompt:', err)
      }
    }

    // Modern browser directory picker if supported
    if (typeof window !== 'undefined' && 'showDirectoryPicker' in window) {
      try {
        // @ts-expect-error showDirectoryPicker is experimental in standard TS lib
        const dirHandle = await window.showDirectoryPicker()
        return `LocalFolder/${dirHandle.name}`
      } catch (err: unknown) {
        if ((err as Error).name !== 'AbortError') {
          console.warn('Directory picker failed or was dismissed:', err)
        }
        return null
      }
    }

    // Web fallback placeholder
    const fallbackPath = prompt('Enter or verify download folder path:', 'Downloads/Media')
    return fallbackPath ? fallbackPath.trim() : null
  }

  public async getDefaultDownloadDir(): Promise<string> {
    return 'Downloads/Media'
  }

  public async checkStorageStats(): Promise<StorageStats> {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      try {
        const estimate = await navigator.storage.estimate()
        const total = estimate.quota || 500 * 1024 * 1024 * 1024 // 500 GB fallback
        const used = estimate.usage || 45 * 1024 * 1024 * 1024
        const free = Math.max(0, total - used)

        return {
          totalBytes: total,
          usedBytes: used,
          freeBytes: free,
          mountLabel: this.isNative ? 'System Primary Drive' : 'Browser Quota (Simulated)',
        }
      } catch {
        // fallback
      }
    }

    // Default simulated storage stats
    const totalBytes = 512 * 1024 * 1024 * 1024 // 512 GB
    const usedBytes = 280 * 1024 * 1024 * 1024 // 280 GB
    const freeBytes = totalBytes - usedBytes

    return {
      totalBytes,
      usedBytes,
      freeBytes,
      mountLabel: 'Local Disk C: (Simulated)',
    }
  }

  public async openInFolder(path: string): Promise<boolean> {
    if (this.isNative) {
      try {
        const { open } = await import('@tauri-apps/plugin-shell')
        await open(path)
        return true
      } catch (err) {
        console.warn('Tauri shell open failed:', err)
      }
    }

    alert(`[Web Simulation] Would open operating system file explorer at: ${path}`)
    return false
  }
}
