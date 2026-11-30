import type { CollisionPolicy } from '@/domain/models/download-options'
import type { CollisionResolution, FileStorageBackend } from './storage-backend'

interface WriteBuffer {
  chunks: Uint8Array[]
  bufferedBytes: number
  append: boolean
}

/**
 * High-performance disk storage backend that streams chunks to the local filesystem
 * via the Vite dev server storage middleware on Windows/Mac/Linux.
 * Eliminates browser memory exhaustion by buffering chunks in bounded 512KB batches.
 */
export class DiskStorageBackend implements FileStorageBackend {
  public readonly isVirtual = false
  private pendingBuffers = new Map<string, WriteBuffer>()
  private baseUrl: string

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl
  }

  private async flushBuffer(filePath: string): Promise<void> {
    const buf = this.pendingBuffers.get(filePath)
    if (!buf || buf.chunks.length === 0) {
      return
    }

    const totalBytes = buf.bufferedBytes
    const merged = new Uint8Array(totalBytes)
    let offset = 0
    for (const chunk of buf.chunks) {
      merged.set(chunk, offset)
      offset += chunk.length
    }

    // Clear buffer before sending
    const append = buf.append
    this.pendingBuffers.delete(filePath)

    const res = await fetch(`${this.baseUrl}/api/storage/write-chunk`, {
      method: 'POST',
      headers: {
        'x-target-path': encodeURIComponent(filePath),
        'x-append': append ? 'true' : 'false',
        'Content-Type': 'application/octet-stream',
      },
      body: merged,
    })

    if (!res.ok) {
      const errText = await res.text()
      throw new Error(`Failed to write file chunk to disk (${filePath}): ${errText}`)
    }
  }

  public async writeChunk(path: string, chunk: Uint8Array, append: boolean): Promise<void> {
    let buf = this.pendingBuffers.get(path)
    if (!buf) {
      buf = {
        chunks: [],
        bufferedBytes: 0,
        append,
      }
      this.pendingBuffers.set(path, buf)
    }

    buf.chunks.push(chunk)
    buf.bufferedBytes += chunk.length

    // Flush batch to disk once buffer exceeds 512 KB
    if (buf.bufferedBytes >= 512 * 1024) {
      await this.flushBuffer(path)
      // Any subsequent writes to this file will append to disk
      buf.append = true
    }
  }

  public async getFileSize(path: string): Promise<number> {
    await this.flushBuffer(path)

    try {
      const res = await fetch(`${this.baseUrl}/api/storage/stat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      if (res.ok) {
        const data = await res.json()
        return data.size || 0
      }
    } catch {
      // Fallback
    }
    return 0
  }

  public async fileExists(path: string): Promise<boolean> {
    await this.flushBuffer(path)

    try {
      const res = await fetch(`${this.baseUrl}/api/storage/stat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      if (res.ok) {
        const data = await res.json()
        return Boolean(data.exists)
      }
    } catch {
      // Fallback
    }
    return false
  }

  public async renameFile(sourcePath: string, destinationPath: string): Promise<void> {
    await this.flushBuffer(sourcePath)

    const res = await fetch(`${this.baseUrl}/api/storage/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourcePath, destinationPath }),
    })

    if (!res.ok) {
      const errText = await res.text()
      throw new Error(`Cannot rename file on disk: ${errText}`)
    }
  }

  public async deleteFile(path: string): Promise<boolean> {
    this.pendingBuffers.delete(path)

    try {
      const res = await fetch(`${this.baseUrl}/api/storage/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      return res.ok
    } catch {
      return false
    }
  }

  public async resolveCollision(
    targetPath: string,
    policy: CollisionPolicy,
  ): Promise<CollisionResolution> {
    await this.flushBuffer(targetPath)

    try {
      const res = await fetch(`${this.baseUrl}/api/storage/resolve-collision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetPath, policy }),
      })

      if (res.ok) {
        const data = await res.json()
        return {
          finalPath: data.finalPath || targetPath,
          shouldSkip: Boolean(data.shouldSkip),
        }
      }
    } catch {
      // Fallback to passthrough
    }

    return {
      finalPath: targetPath,
      shouldSkip: false,
    }
  }

  public async getBuffer(path: string): Promise<Uint8Array | null> {
    await this.flushBuffer(path)

    try {
      const res = await fetch(`${this.baseUrl}/api/storage/read-file?path=${encodeURIComponent(path)}`)
      if (res.ok) {
        const arrayBuf = await res.arrayBuffer()
        return new Uint8Array(arrayBuf)
      }
    } catch {
      // Fallback
    }
    return null
  }
}

/**
 * Checks if local server filesystem API is accessible.
 */
export async function checkServerStorageAvailable(baseUrl = ''): Promise<boolean> {
  if (typeof window === 'undefined' || !window.fetch) {
    return false
  }

  try {
    const res = await fetch(`${baseUrl}/api/storage/health`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
    })
    if (!res.ok) return false
    const data = await res.json()
    return data?.serverFs === true
  } catch {
    return false
  }
}

/**
 * Checks if local server yt-dlp API is accessible.
 */
export async function checkServerYtdlAvailable(baseUrl = ''): Promise<boolean> {
  if (typeof window === 'undefined' || !window.fetch) {
    return false
  }

  try {
    const res = await fetch(`${baseUrl}/api/ytdl/health`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
    })
    if (!res.ok) return false
    const data = await res.json()
    return data?.ytdlp === true
  } catch {
    return false
  }
}

