import type { SourceAdapter } from '../contracts/source-adapter'
import { DownloadDomainError } from '@/domain/models/errors'

export class ProviderRegistry {
  private adapters: SourceAdapter[] = []

  public register(adapter: SourceAdapter, prepend = false): void {
    if (!this.adapters.some((a) => a.id === adapter.id)) {
      if (prepend) {
        this.adapters.unshift(adapter)
      } else {
        this.adapters.push(adapter)
      }
    }
  }

  public getAdapterForUrl(url: string): SourceAdapter {
    const adapter = this.findAdapterForUrl(url)
    if (adapter) return adapter

    throw new DownloadDomainError(
      `No supported source adapter found for URL: ${url}`,
      'unsupported_source',
      'ERR_UNSUPPORTED_SOURCE',
      false,
      'Ensure the URL is a supported YouTube video/playlist, manifest, or direct media link.',
    )
  }

  public findAdapterForUrl(url: string): SourceAdapter | null {
    for (const adapter of this.adapters) {
      if (adapter.canHandle(url)) {
        return adapter
      }
    }
    return null
  }

  public getAdapterById(id: string): SourceAdapter | null {
    return this.adapters.find((a) => a.id === id) || null
  }

  public getAllAdapters(): readonly SourceAdapter[] {
    return this.adapters
  }

  public clear(): void {
    this.adapters = []
  }
}

