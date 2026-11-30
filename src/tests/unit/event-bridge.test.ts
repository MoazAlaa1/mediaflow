import { describe, it, expect } from 'vitest'
import { DownloadEventBridge } from '@/services/engine/event-bridge'
import type { JobProgressEvent, JobStatusChangeEvent } from '@/domain/models/download-events'

describe('DownloadEventBridge', () => {
  it('generates strictly monotonic sequence numbers per job', () => {
    const bridge = new DownloadEventBridge()

    const e1 = bridge.emitJobProgress('job-1', {
      percent: 10,
      downloadedBytes: 100,
      totalBytes: 1000,
      speedBytesPerSec: 50,
      etaSeconds: 18,
      currentStage: 'Downloading',
    })

    const e2 = bridge.emitJobProgress('job-1', {
      percent: 20,
      downloadedBytes: 200,
      totalBytes: 1000,
      speedBytesPerSec: 50,
      etaSeconds: 16,
      currentStage: 'Downloading',
    })

    const eOther = bridge.emitJobProgress('job-2', {
      percent: 5,
      downloadedBytes: 50,
      totalBytes: 1000,
      speedBytesPerSec: 50,
      etaSeconds: 19,
      currentStage: 'Downloading',
    })

    expect(e1.seq).toBe(1)
    expect(e2.seq).toBe(2)
    expect(eOther.seq).toBe(1) // Independent sequence for job-2
    expect(e1.id).not.toBe(e2.id)
  })

  it('delivers typed events to subscribed listeners', () => {
    const bridge = new DownloadEventBridge()
    const receivedProgress: JobProgressEvent[] = []
    const receivedStatus: JobStatusChangeEvent[] = []

    const unsubProgress = bridge.onJobProgress((event) => receivedProgress.push(event))
    const unsubStatus = bridge.onJobStatusChange((event) => receivedStatus.push(event))

    bridge.emitJobProgress('job-1', {
      percent: 50,
      downloadedBytes: 500,
      totalBytes: 1000,
      speedBytesPerSec: 100,
      etaSeconds: 5,
      currentStage: 'Halfway',
    })

    bridge.emitJobStatusChange('job-1', 'completed', null, 'Downloads/Media/video.mp4')

    expect(receivedProgress.length).toBe(1)
    expect(receivedProgress[0].progress.percent).toBe(50)

    expect(receivedStatus.length).toBe(1)
    expect(receivedStatus[0].status).toBe('completed')
    expect(receivedStatus[0].outputPath).toBe('Downloads/Media/video.mp4')

    unsubProgress()
    unsubStatus()

    bridge.emitJobProgress('job-1', {
      percent: 60,
      downloadedBytes: 600,
      totalBytes: 1000,
      speedBytesPerSec: 100,
      etaSeconds: 4,
      currentStage: 'Downloading',
    })

    expect(receivedProgress.length).toBe(1) // Unsubscribed, no new events received
  })

  it('buffers and limits diagnostic logs', () => {
    const bridge = new DownloadEventBridge()

    bridge.log('info', 'TestContext', 'Informational message')
    bridge.log('warn', 'TestContext', 'Warning message', { attempt: 2 })
    bridge.log('error', 'TestContext', 'Error message')

    const logs = bridge.getRecentLogs()
    expect(logs.length).toBe(3)
    expect(logs[0].level).toBe('info')
    expect(logs[1].level).toBe('warn')
    expect(logs[1].details?.attempt).toBe(2)
    expect(logs[2].level).toBe('error')

    bridge.clearLogs()
    expect(bridge.getRecentLogs().length).toBe(0)
  })
})
