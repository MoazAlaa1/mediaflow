import { ProviderRegistry } from './adapters/provider-registry'
import { HttpMediaSourceAdapter } from './adapters/http-media-adapter'
import { YouTubeSourceAdapter } from './adapters/youtube-adapter'
import { PlaylistManifestAdapter } from './adapters/playlist-manifest-adapter'
import { MockSourceAdapter } from './adapters/mock-source-adapter'
import { HttpDownloadEngine } from './engine/http-download-engine'
import { DownloadEventBridge } from './engine/event-bridge'
import { MemoryStorageBackend } from './engine/storage/memory-storage'
import { HybridStorageBackend } from './engine/storage/hybrid-storage'
import { LocalStorageQueueRepository } from './repositories/local-queue-repository'
import { LocalStorageSettingsRepository } from './repositories/local-settings-repository'
import { WebFileSystemService } from './filesystem/web-filesystem-service'
import type { DownloadEngine } from './contracts/download-engine'
import type { DownloadQueueRepository } from './contracts/queue-repository'
import type { SettingsRepository } from './contracts/settings-repository'
import type { FileSystemService } from './contracts/filesystem-service'
import type { FileStorageBackend } from './engine/storage/storage-backend'

export interface ServiceContainerOptions {
  engine?: DownloadEngine
  storage?: FileStorageBackend
  eventBridge?: DownloadEventBridge
  queueRepo?: DownloadQueueRepository
  settingsRepo?: SettingsRepository
  fsService?: FileSystemService
}

export class ServiceContainer {
  public readonly registry: ProviderRegistry
  public readonly engine: DownloadEngine
  public readonly eventBridge: DownloadEventBridge
  public readonly storage: FileStorageBackend
  public readonly queueRepo: DownloadQueueRepository
  public readonly settingsRepo: SettingsRepository
  public readonly fsService: FileSystemService

  constructor(options?: ServiceContainerOptions) {
    this.registry = new ProviderRegistry()

    // Register official & permitted providers (order matters: specialized first, generic, then demo mock)
    this.registry.register(new YouTubeSourceAdapter())
    this.registry.register(new PlaylistManifestAdapter())
    this.registry.register(new HttpMediaSourceAdapter())
    this.registry.register(new MockSourceAdapter())

    this.eventBridge = options?.eventBridge || new DownloadEventBridge()
    this.storage = options?.storage || new HybridStorageBackend()

    this.fsService = options?.fsService || new WebFileSystemService()
    this.queueRepo = options?.queueRepo || new LocalStorageQueueRepository()
    this.settingsRepo = options?.settingsRepo || new LocalStorageSettingsRepository()

    this.engine =
      options?.engine ||
      new HttpDownloadEngine(this.storage, this.eventBridge, this.registry, {
        fsService: this.fsService,
      })
  }
}

// Global default service container instance
export const services = new ServiceContainer()

