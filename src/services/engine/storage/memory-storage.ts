import type { CollisionPolicy } from '@/domain/models/download-options'
import type { CollisionResolution, FileStorageBackend } from './storage-backend'
import { resolveFileCollision } from './collision-resolver'

interface MemoryFile {
  chunks: Uint8Array[]
  totalSize: number
  cachedBuffer?: Uint8Array
}

export class MemoryStorageBackend implements FileStorageBackend {
  public readonly isVirtual = true
  private files = new Map<string, MemoryFile>()

  public async writeChunk(path: string, chunk: Uint8Array, append: boolean): Promise<void> {
    const existing = this.files.get(path)
    if (!append || !existing) {
      this.files.set(path, {
        chunks: [chunk],
        totalSize: chunk.length,
      })
      return
    }

    existing.chunks.push(chunk)
    existing.totalSize += chunk.length
    existing.cachedBuffer = undefined
  }

  public async getFileSize(path: string): Promise<number> {
    const file = this.files.get(path)
    return file ? file.totalSize : 0
  }

  public async fileExists(path: string): Promise<boolean> {
    return this.files.has(path)
  }

  public async renameFile(sourcePath: string, destinationPath: string): Promise<void> {
    const file = this.files.get(sourcePath)
    if (!file) {
      throw new Error(`Cannot rename file: source path "${sourcePath}" does not exist`)
    }
    this.files.set(destinationPath, file)
    this.files.delete(sourcePath)
  }

  public async deleteFile(path: string): Promise<boolean> {
    return this.files.delete(path)
  }

  public async resolveCollision(targetPath: string, policy: CollisionPolicy): Promise<CollisionResolution> {
    return resolveFileCollision(targetPath, policy, (p) => this.fileExists(p))
  }

  public getBuffer(path: string): Uint8Array | null {
    const file = this.files.get(path)
    if (!file) return null
    if (file.cachedBuffer) return file.cachedBuffer

    const combined = new Uint8Array(file.totalSize)
    let offset = 0
    for (const chunk of file.chunks) {
      combined.set(chunk, offset)
      offset += chunk.length
    }
    file.cachedBuffer = combined
    return combined
  }

  public clear(): void {
    this.files.clear()
  }

  public listFiles(): string[] {
    return Array.from(this.files.keys())
  }
}
