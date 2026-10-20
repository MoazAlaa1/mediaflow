import { MockSourceAdapter } from './adapters/mock-source-adapter'
import { ProviderRegistry } from './adapters/provider-registry'
import { SimulatedDownloadEngine } from './engine/simulated-download-engine'
import { LocalStorageQueueRepository } from './repositories/local-queue-repository'
import { LocalStorageSettingsRepository } from './repositories/local-settings-repository'
import { WebFileSystemService } from './filesystem/web-filesystem-service'
import type { DownloadEngine } from './contracts/download-engine'
import type { DownloadQueueRepository } from './contracts/queue-repository'
import type { SettingsRepository } from './contracts/settings-repository'
import type { FileSystemService } from './contracts/filesystem-service'

export class ServiceContainer {
  public readonly registry: ProviderRegistry
  public readonly engine: DownloadEngine
  public readonly queueRepo: DownloadQueueRepository
  public readonly settingsRepo: SettingsRepository
  public readonly fsService: FileSystemService

  constructor() {
    this.registry = new ProviderRegistry()
    this.registry.register(new MockSourceAdapter())

    this.engine = new SimulatedDownloadEngine()
    this.queueRepo = new LocalStorageQueueRepository()
    this.settingsRepo = new LocalStorageSettingsRepository()
    this.fsService = new WebFileSystemService()
  }
}

// Global default service container instance
export const services = new ServiceContainer()
