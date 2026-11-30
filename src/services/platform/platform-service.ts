export type RuntimePlatform = 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'web'

export interface PlatformCapabilities {
  platform: RuntimePlatform
  isNative: boolean
  isMobile: boolean
  isDesktop: boolean
  hasFileSystemAccess: boolean
  hasBackgroundExecution: boolean
  backgroundStrategy: 'tray_service' | 'foreground_service' | 'urlsession_restricted' | 'wakelock_web'
  supportsNotifications: boolean
  supportsSharing: boolean
}

export class PlatformService {
  private platform: RuntimePlatform
  private wakeLockSentinel: any = null
  private networkListeners = new Set<(isOnline: boolean) => void>()

  constructor() {
    this.platform = this.detectPlatform()
    this.setupNetworkMonitoring()
  }

  private detectPlatform(): RuntimePlatform {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return 'windows' // default build environment
    }

    const ua = navigator.userAgent.toLowerCase()

    if (/android/i.test(ua)) return 'android'
    if (/iphone|ipad|ipod/i.test(ua)) return 'ios'
    if (/win/i.test(ua)) return 'windows'
    if (/mac/i.test(ua)) return 'macos'
    if (/linux/i.test(ua)) return 'linux'

    return 'web'
  }

  public getPlatform(): RuntimePlatform {
    return this.platform
  }

  public getCapabilities(): PlatformCapabilities {
    const isNative = typeof window !== 'undefined' && Boolean((window as any).__TAURI_INTERNALS__)
    const isMobile = this.platform === 'android' || this.platform === 'ios'
    const isDesktop = this.platform === 'windows' || this.platform === 'macos' || this.platform === 'linux'

    let backgroundStrategy: PlatformCapabilities['backgroundStrategy'] = 'wakelock_web'
    if (this.platform === 'ios') {
      backgroundStrategy = 'urlsession_restricted'
    } else if (this.platform === 'android') {
      backgroundStrategy = 'foreground_service'
    } else if (isDesktop) {
      backgroundStrategy = 'tray_service'
    }

    return {
      platform: this.platform,
      isNative,
      isMobile,
      isDesktop,
      hasFileSystemAccess: isDesktop || (isNative && this.platform === 'android'),
      hasBackgroundExecution: isDesktop || this.platform === 'android',
      backgroundStrategy,
      supportsNotifications: typeof window !== 'undefined' && 'Notification' in window,
      supportsSharing: typeof window !== 'undefined' && 'share' in navigator,
    }
  }

  /**
   * Sends a native or Web notification for completed or failed jobs.
   */
  public async sendNotification(title: string, options?: { body?: string; icon?: string }): Promise<boolean> {
    if (typeof window === 'undefined') return false

    // Try Web Notification API if permitted
    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, {
          body: options?.body,
          icon: options?.icon || '/favicon.ico',
        })
        return true
      } else if (Notification.permission !== 'denied') {
        const perm = await Notification.requestPermission()
        if (perm === 'granted') {
          new Notification(title, {
            body: options?.body,
            icon: options?.icon || '/favicon.ico',
          })
          return true
        }
      }
    }

    return false
  }

  /**
   * Shares a completed media file or URL using system share sheet.
   */
  public async shareMedia(title: string, urlOrPath: string): Promise<boolean> {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title,
          text: `Download completed: ${title}`,
          url: urlOrPath.startsWith('http') ? urlOrPath : undefined,
        })
        return true
      } catch (err: unknown) {
        if ((err as Error).name !== 'AbortError') {
          console.warn('Native share failed:', err)
        }
        return false
      }
    }
    return false
  }

  /**
   * Requests a screen wake lock to prevent the device from sleeping during long media downloads.
   */
  public async acquireWakeLock(): Promise<boolean> {
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      try {
        this.wakeLockSentinel = await (navigator as any).wakeLock.request('screen')
        return true
      } catch {
        // WakeLock rejected
        return false
      }
    }
    return false
  }

  public releaseWakeLock(): void {
    if (this.wakeLockSentinel) {
      try {
        this.wakeLockSentinel.release()
      } catch {
        // ignore
      }
      this.wakeLockSentinel = null
    }
  }

  /**
   * Returns current network connectivity status.
   */
  public isOnline(): boolean {
    if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
      return navigator.onLine
    }
    return true
  }

  public onNetworkChange(callback: (isOnline: boolean) => void): () => void {
    this.networkListeners.add(callback)
    return () => {
      this.networkListeners.delete(callback)
    }
  }

  private setupNetworkMonitoring(): void {
    if (typeof window === 'undefined') return

    window.addEventListener('online', () => {
      for (const listener of this.networkListeners) {
        listener(true)
      }
    })

    window.addEventListener('offline', () => {
      for (const listener of this.networkListeners) {
        listener(false)
      }
    })
  }
}

export const platformService = new PlatformService()
