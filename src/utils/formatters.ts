/**
 * Formats a byte number into human-readable string (B, KB, MB, GB, TB).
 */
export function formatBytes(bytes: number | null | undefined, decimals = 2): string {
  if (bytes === null || bytes === undefined || isNaN(bytes)) {
    return 'Unknown'
  }
  if (bytes === 0) return '0 B'

  const k = 1024
  const dm = decimals < 0 ? 0 : decimals
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

  const i = Math.floor(Math.log(Math.abs(bytes)) / Math.log(k))
  const clampedIndex = Math.min(i, sizes.length - 1)

  return `${parseFloat((bytes / Math.pow(k, clampedIndex)).toFixed(dm))} ${sizes[clampedIndex]}`
}

/**
 * Formats seconds into HH:MM:SS or MM:SS duration string.
 */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || isNaN(seconds) || seconds < 0) {
    return '0:00'
  }

  const sec = Math.floor(seconds)
  const hrs = Math.floor(sec / 3600)
  const mins = Math.floor((sec % 3600) / 60)
  const remainingSecs = sec % 60

  const pad = (n: number) => n.toString().padStart(2, '0')

  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(remainingSecs)}`
  }
  return `${mins}:${pad(remainingSecs)}`
}

/**
 * Formats transfer speed in bytes/sec into a readable string (e.g. 4.5 MB/s).
 */
export function formatSpeed(bytesPerSec: number | null | undefined): string {
  if (!bytesPerSec || bytesPerSec <= 0 || isNaN(bytesPerSec)) {
    return '0 B/s'
  }
  return `${formatBytes(bytesPerSec)}/s`
}

/**
 * Formats estimated time remaining in seconds (e.g. "1m 30s", "45s", "2h 10m").
 */
export function formatEta(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || isNaN(seconds) || seconds <= 0 || !isFinite(seconds)) {
    return '--'
  }

  const sec = Math.round(seconds)
  if (sec < 60) {
    return `${sec}s`
  }
  const mins = Math.floor(sec / 60)
  const remSec = sec % 60
  if (mins < 60) {
    return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`
  }

  const hrs = Math.floor(mins / 60)
  const remMin = mins % 60
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`
}

/**
 * Formats an ISO date string into readable date and time.
 */
export function formatDate(isoString: string): string {
  try {
    const d = new Date(isoString)
    if (isNaN(d.getTime())) return 'Invalid date'
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return 'Invalid date'
  }
}
