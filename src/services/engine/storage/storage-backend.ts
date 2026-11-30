import type { CollisionPolicy } from '@/domain/models/download-options'

export interface CollisionResolution {
  finalPath: string
  shouldSkip: boolean
}

export interface FileStorageBackend {
  readonly isVirtual: boolean
  writeChunk(path: string, chunk: Uint8Array, append: boolean): Promise<void>
  getFileSize(path: string): Promise<number>
  fileExists(path: string): Promise<boolean>
  renameFile(sourcePath: string, destinationPath: string): Promise<void>
  deleteFile(path: string): Promise<boolean>
  resolveCollision(targetPath: string, policy: CollisionPolicy): Promise<CollisionResolution>
}
