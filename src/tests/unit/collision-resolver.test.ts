import { describe, it, expect } from 'vitest'
import {
  buildSafeFilename,
  resolveFileCollision,
} from '@/services/engine/storage/collision-resolver'
import { MemoryStorageBackend } from '@/services/engine/storage/memory-storage'

describe('CollisionResolver & Filename Sanitization', () => {
  it('builds safe sanitized filenames stripping dangerous characters', () => {
    const rawTitle = 'Awesome Video: Special & "Crazy" / Path \\ Traversal .. ($100)'
    const safe = buildSafeFilename(rawTitle, 'abc123', '1080p', 'mp4')

    expect(safe).not.toContain('/')
    expect(safe).not.toContain('\\')
    expect(safe).not.toContain('..')
    expect(safe).not.toContain(':')
    expect(safe).not.toContain('&')
    expect(safe).not.toContain('$')
    expect(safe).toContain('Awesome Video_ Special _ _Crazy_ _ Path _ Traversal .')
    expect(safe.endsWith('.mp4')).toBe(true)
  })

  it('resolves collisions according to overwrite policy', async () => {
    const checkExists = async (p: string) => p === 'Downloads/Media/video.mp4'
    const result = await resolveFileCollision('Downloads/Media/video.mp4', 'overwrite', checkExists)

    expect(result.finalPath).toBe('Downloads/Media/video.mp4')
    expect(result.shouldSkip).toBe(false)
  })

  it('resolves collisions according to skip policy', async () => {
    const checkExists = async (p: string) => p === 'Downloads/Media/video.mp4'
    const result = await resolveFileCollision('Downloads/Media/video.mp4', 'skip', checkExists)

    expect(result.finalPath).toBe('Downloads/Media/video.mp4')
    expect(result.shouldSkip).toBe(true)
  })

  it('resolves collisions according to rename policy with incrementing suffix', async () => {
    const existing = new Set([
      'Downloads/Media/video.mp4',
      'Downloads/Media/video (1).mp4',
    ])
    const checkExists = async (p: string) => existing.has(p)

    const result = await resolveFileCollision('Downloads/Media/video.mp4', 'rename', checkExists)
    expect(result.finalPath).toBe('Downloads/Media/video (2).mp4')
    expect(result.shouldSkip).toBe(false)
  })

  it('integrates with MemoryStorageBackend for chunk writing, collision, and atomic finalization', async () => {
    const storage = new MemoryStorageBackend()

    // 1. Write an existing file
    await storage.writeChunk('Downloads/Media/clip.mp4', new Uint8Array([1, 2, 3]), false)
    expect(await storage.fileExists('Downloads/Media/clip.mp4')).toBe(true)

    // 2. Resolve collision for another file with same name
    const collision = await storage.resolveCollision('Downloads/Media/clip.mp4', 'rename')
    expect(collision.finalPath).toBe('Downloads/Media/clip (1).mp4')

    // 3. Write temp .part file and atomically finalize
    const tempPath = `${collision.finalPath}.part`
    await storage.writeChunk(tempPath, new Uint8Array([4, 5, 6, 7]), false)
    expect(await storage.getFileSize(tempPath)).toBe(4)

    // 4. Atomically rename .part to final destination
    await storage.renameFile(tempPath, collision.finalPath)
    expect(await storage.fileExists(tempPath)).toBe(false)
    expect(await storage.fileExists(collision.finalPath)).toBe(true)
    expect(await storage.getFileSize(collision.finalPath)).toBe(4)

    // 5. Cleanup
    await storage.deleteFile(collision.finalPath)
    expect(await storage.fileExists(collision.finalPath)).toBe(false)
  })
})
