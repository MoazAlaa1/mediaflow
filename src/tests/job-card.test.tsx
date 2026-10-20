import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { JobCard } from '@/features/downloads/JobCard'
import type { DownloadJob } from '@/domain/models/download-job'
import { DEFAULT_DOWNLOAD_OPTIONS } from '@/domain/models/download-options'

const mockJob: DownloadJob = {
  id: 'test-job-card-1',
  url: 'https://www.youtube.com/watch?v=mock123',
  metadata: {
    id: 'mock123',
    title: 'Architectural Rendering Masterclass',
    author: 'ArchStudio',
    durationSeconds: 420, // 7:00
    thumbnailUrl: 'https://example.com/thumb.jpg',
    sourceUrl: 'https://www.youtube.com/watch?v=mock123',
    provider: 'mock',
    isPlaylist: false,
    availableFormats: [],
  },
  options: {
    ...DEFAULT_DOWNLOAD_OPTIONS,
    format: 'mp4',
    quality: '1080p',
  },
  status: 'downloading',
  progress: {
    percent: 65,
    downloadedBytes: 182 * 1024 * 1024,
    totalBytes: 280 * 1024 * 1024,
    speedBytesPerSec: 5.2 * 1024 * 1024,
    etaSeconds: 19,
    currentStage: 'Downloading media chunks (65%)',
  },
  error: null,
  createdAt: new Date().toISOString(),
  startedAt: new Date().toISOString(),
  completedAt: null,
  outputPath: null,
  playlistId: null,
  playlistIndex: null,
}

describe('JobCard Component', () => {
  it('renders title, author, quality tag, and format badge', () => {
    render(<JobCard job={mockJob} />)

    expect(screen.getByText('Architectural Rendering Masterclass')).toBeInTheDocument()
    expect(screen.getByText('ArchStudio')).toBeInTheDocument()
    expect(screen.getByText('1080p')).toBeInTheDocument()
    expect(screen.getByText('mp4')).toBeInTheDocument()
    expect(screen.getByText('Downloading')).toBeInTheDocument()
  })

  it('renders progress percentage and stage', () => {
    render(<JobCard job={mockJob} />)

    expect(screen.getByText('65%')).toBeInTheDocument()
    expect(screen.getByText('Downloading media chunks (65%)')).toBeInTheDocument()
  })

  it('renders pause action when status is downloading', () => {
    render(<JobCard job={mockJob} />)

    const pauseButton = screen.getByLabelText('Pause download')
    expect(pauseButton).toBeInTheDocument()
  })

  it('renders resume action when status is paused', () => {
    const pausedJob: DownloadJob = {
      ...mockJob,
      status: 'paused',
    }

    render(<JobCard job={pausedJob} />)

    const resumeButton = screen.getByLabelText('Resume download')
    expect(resumeButton).toBeInTheDocument()
  })
})
