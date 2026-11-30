import type { CollisionPolicy } from '@/domain/models/download-options'
import type { CollisionResolution, FileStorageBackend } from './storage-backend'
import { MemoryStorageBackend } from './memory-storage'
import { DiskStorageBackend, checkServerStorageAvailable } from './disk-storage'

/**
 * Hybrid storage backend that dynamically routes to the native disk storage API
 * when running inside the browser dev server, or falls back to memory storage in test runners.
 */
export class HybridStorageBackend implements FileStorageBackend {
  private disk = new DiskStorageBackend()
  private memory = new MemoryStorageBackend()
  private useDisk: boolean | null = null

  public get isVirtual(): boolean {
    return this.useDisk === false
  }

  private async getBackend(): Promise<FileStorageBackend> {
    if (this.useDisk === null) {
      try {
        this.useDisk = await checkServerStorageAvailable()
      } catch {
        this.useDisk = false
      }
    }
    return this.useDisk ? this.disk : this.memory
  }

  public async writeChunk(path: string, chunk: Uint8Array, append: boolean): Promise<void> {
    const backend = await this.getBackend()
    return backend.writeChunk(path, chunk, append)
  }

  public async getFileSize(path: string): Promise<number> {
    const backend = await this.getBackend()
    return backend.getFileSize(path)
  }

  public async fileExists(path: string): Promise<boolean> {
    const backend = await this.getBackend()
    return backend.fileExists(path)
  }

  public async renameFile(sourcePath: string, destinationPath: string): Promise<void> {
    const backend = await this.getBackend()
    return backend.renameFile(sourcePath, destinationPath)
  }

  public async deleteFile(path: string): Promise<boolean> {
    const backend = await this.getBackend()
    return backend.deleteFile(path)
  }

  public async resolveCollision(
    targetPath: string,
    policy: CollisionPolicy,
  ): Promise<CollisionResolution> {
    const backend = await this.getBackend()
    return backend.resolveCollision(targetPath, policy)
  }

  public getBuffer(path: string): Uint8Array | null {
    if (this.useDisk) {
      return null
    }
    return this.memory.getBuffer(path)
  }

  public clear(): void {
    this.memory.clear()
  }
}
