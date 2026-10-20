import { describe, it, expect } from 'vitest'
import { formatBytes, formatDuration, formatSpeed, formatEta } from '@/utils/formatters'

describe('Formatting Utilities', () => {
  describe('formatBytes', () => {
    it('handles zero and nulls gracefully', () => {
      expect(formatBytes(0)).toBe('0 B')
      expect(formatBytes(null)).toBe('Unknown')
      expect(formatBytes(undefined)).toBe('Unknown')
      expect(formatBytes(NaN)).toBe('Unknown')
    })

    it('formats metric boundaries accurately', () => {
      expect(formatBytes(1024)).toBe('1 KB')
      expect(formatBytes(1024 * 1024)).toBe('1 MB')
      expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB')
      expect(formatBytes(1024 * 1024 * 1024)).toBe('1 GB')
      expect(formatBytes(2.5 * 1024 * 1024 * 1024 * 1024)).toBe('2.5 TB')
    })
  })

  describe('formatDuration', () => {
    it('handles zero and edge conditions', () => {
      expect(formatDuration(0)).toBe('0:00')
      expect(formatDuration(null)).toBe('0:00')
      expect(formatDuration(-10)).toBe('0:00')
    })

    it('formats seconds into MM:SS format', () => {
      expect(formatDuration(45)).toBe('0:45')
      expect(formatDuration(65)).toBe('1:05')
      expect(formatDuration(599)).toBe('9:59')
    })

    it('formats hours into HH:MM:SS format', () => {
      expect(formatDuration(3600)).toBe('1:00:00')
      expect(formatDuration(3665)).toBe('1:01:05')
      expect(formatDuration(7322)).toBe('2:02:02')
    })
  })

  describe('formatSpeed', () => {
    it('formats speeds in bytes/sec into MB/s or KB/s', () => {
      expect(formatSpeed(0)).toBe('0 B/s')
      expect(formatSpeed(null)).toBe('0 B/s')
      expect(formatSpeed(1024 * 1024)).toBe('1 MB/s')
      expect(formatSpeed(5.4 * 1024 * 1024)).toBe('5.4 MB/s')
    })
  })

  describe('formatEta', () => {
    it('formats remaining seconds', () => {
      expect(formatEta(null)).toBe('--')
      expect(formatEta(0)).toBe('--')
      expect(formatEta(45)).toBe('45s')
      expect(formatEta(125)).toBe('2m 5s')
      expect(formatEta(3600)).toBe('1h')
      expect(formatEta(3665)).toBe('1h 1m')
    })
  })
})
