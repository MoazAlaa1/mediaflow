import { describe, it, expect } from 'vitest'
import { classifyMediaUrl, sanitizeFilename, MediaUrlSchema } from '@/utils/url-validator'

describe('URL Validator & Classifier', () => {
  it('validates correct HTTP and HTTPS URLs', () => {
    expect(MediaUrlSchema.safeParse('https://www.youtube.com/watch?v=dQw4w9WgXcQ').success).toBe(true)
    expect(MediaUrlSchema.safeParse('http://example.com/video.mp4').success).toBe(true)
    expect(MediaUrlSchema.safeParse('not-a-url').success).toBe(false)
    expect(MediaUrlSchema.safeParse('').success).toBe(false)
    expect(MediaUrlSchema.safeParse('ftp://example.com/file').success).toBe(false)
  })

  it('classifies YouTube standard video URL', () => {
    const res = classifyMediaUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    expect(res.isValid).toBe(true)
    expect(res.provider).toBe('youtube')
    expect(res.isPlaylist).toBe(false)
    expect(res.videoId).toBe('dQw4w9WgXcQ')
  })

  it('classifies youtu.be shortened URL', () => {
    const res = classifyMediaUrl('https://youtu.be/dQw4w9WgXcQ')
    expect(res.isValid).toBe(true)
    expect(res.provider).toBe('youtube')
    expect(res.isPlaylist).toBe(false)
    expect(res.videoId).toBe('dQw4w9WgXcQ')
  })

  it('classifies YouTube Shorts URL', () => {
    const res = classifyMediaUrl('https://www.youtube.com/shorts/abc123XYZ')
    expect(res.isValid).toBe(true)
    expect(res.provider).toBe('youtube')
    expect(res.isPlaylist).toBe(false)
    expect(res.videoId).toBe('abc123XYZ')
  })

  it('classifies YouTube Playlist URL correctly', () => {
    const res = classifyMediaUrl('https://www.youtube.com/playlist?list=PLrAXtmErZgOdP_8GzKt')
    expect(res.isValid).toBe(true)
    expect(res.provider).toBe('youtube')
    expect(res.isPlaylist).toBe(true)
    expect(res.playlistId).toBe('PLrAXtmErZgOdP_8GzKt')
  })

  it('classifies generic media URL', () => {
    const res = classifyMediaUrl('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4')
    expect(res.isValid).toBe(true)
    expect(res.provider).toBe('generic')
    expect(res.isPlaylist).toBe(false)
  })

  it('sanitizes filenames preventing path traversal and shell injection', () => {
    const unsafeName = '../../../etc/passwd; rm -rf / | `evil` "test" <file>'
    const safeName = sanitizeFilename(unsafeName)

    expect(safeName).not.toContain('../')
    expect(safeName).not.toContain(';')
    expect(safeName).not.toContain('|')
    expect(safeName).not.toContain('`')
    expect(safeName).not.toContain('"')
    expect(safeName).not.toContain('<')
    expect(safeName).not.toContain('>')
  })
})
