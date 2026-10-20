import type { SourceAdapter } from '../contracts/source-adapter'
import { DownloadDomainError } from '@/domain/models/errors'

export class ProviderRegistry {
  private adapters: SourceAdapter[] = []

  public register(adapter: SourceAdapter): void {
    // Avoid duplicate registration
    if (!this.adapters.some((a) => a.id === adapter.id)) {
      this.adapters.push(adapter)
    }
  }

  public getAdapterForUrl(url: string): SourceAdapter {
    for (const adapter of this.adapters) {
      if (adapter.canHandle(url)) {
        return adapter
      }
    }
    throw new DownloadDomainError(
      `No supported source adapter found for URL: ${url}`,
      'unsupported_source',
      'ERR_UNSUPPORTED_SOURCE',
      false,
      'Ensure the URL is a supported YouTube video/playlist or direct media link.',
    )
  }

  public getAllAdapters(): readonly SourceAdapter[] {
    return this.adapters
  }
}
