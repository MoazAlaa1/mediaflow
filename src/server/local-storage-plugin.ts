import type { Plugin } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, type ChildProcess } from 'node:child_process'

function findYtDlpBinary(): string {
  const userProfile = process.env.USERPROFILE || process.env.HOME || ''
  const localBin = path.join(userProfile, '.local', 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')
  if (fs.existsSync(localBin)) {
    return localBin
  }
  return 'yt-dlp'
}

function findFFmpegLocation(): string {
  const localAppData = process.env.LOCALAPPDATA || ''
  if (localAppData) {
    const wingetDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages')
    if (fs.existsSync(wingetDir)) {
      try {
        const pkgs = fs.readdirSync(wingetDir)
        for (const pkg of pkgs) {
          if (pkg.toLowerCase().includes('ffmpeg')) {
            const pkgPath = path.join(wingetDir, pkg)
            const sub = fs.readdirSync(pkgPath)
            for (const s of sub) {
              const binDir = path.join(pkgPath, s, 'bin')
              if (fs.existsSync(path.join(binDir, 'ffmpeg.exe'))) {
                return binDir
              }
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }
  return ''
}

function parseUnitSize(valStr: string): number {
  if (!valStr || valStr === 'NA') return 0
  const clean = valStr.trim()
  const match = clean.match(/^([0-9.]+)\s*([a-zA-Z]+)?$/)
  if (!match) return 0
  const num = parseFloat(match[1])
  const unit = (match[2] || '').toLowerCase()
  if (unit.startsWith('k')) return Math.round(num * 1024)
  if (unit.startsWith('m')) return Math.round(num * 1024 * 1024)
  if (unit.startsWith('g')) return Math.round(num * 1024 * 1024 * 1024)
  if (unit.startsWith('t')) return Math.round(num * 1024 * 1024 * 1024 * 1024)
  return Math.round(num)
}

function parseEtaSeconds(etaStr: string): number | null {
  if (!etaStr || etaStr === 'NA') return null
  const parts = etaStr.trim().split(':').map(Number)
  if (parts.some(isNaN)) return null
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2]
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1]
  }
  if (parts.length === 1) {
    return parts[0]
  }
  return null
}

/**
 * Vite plugin that provides native filesystem storage endpoints to the browser app
 * during development, allowing direct file writes, stats, and atomic renames to local disks
 * (e.g. D:\My Learning\AI\Abo Bakr\mini-RAG), as well as real-time yt-dlp media extraction & downloads.
 */
export function localStoragePlugin(): Plugin {
  const activeYtdlProcesses = new Map<string, ChildProcess>()

  return {
    name: 'mediaflow-local-storage-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || ''

        if (!url.startsWith('/api/storage/') && !url.startsWith('/api/ytdl/')) {
          return next()
        }

        // Endpoint: /api/ytdl/health
        if (url === '/api/ytdl/health' && req.method === 'GET') {
          const ytdlpBin = findYtDlpBinary()
          const ffmpegDir = findFFmpegLocation()
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ status: 'ok', ytdlp: true, ytdlpPath: ytdlpBin, ffmpegDir }))
          return
        }

        // Endpoint: /api/ytdl/abort
        if (url === '/api/ytdl/abort' && req.method === 'POST') {
          let bodyStr = ''
          req.on('data', (c) => { bodyStr += c })
          req.on('end', () => {
            try {
              const body = JSON.parse(bodyStr || '{}')
              const jobId = body.jobId
              if (jobId && activeYtdlProcesses.has(jobId)) {
                const proc = activeYtdlProcesses.get(jobId)
                if (proc && !proc.killed) {
                  if (process.platform === 'win32' && proc.pid) {
                    spawn('taskkill', ['/pid', String(proc.pid), '/f', '/t'])
                  } else {
                    proc.kill('SIGTERM')
                  }
                }
                activeYtdlProcesses.delete(jobId)
              }
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: true }))
            } catch (err: unknown) {
              res.statusCode = 500
              res.end(JSON.stringify({ error: String(err) }))
            }
          })
          return
        }

        // Endpoint: /api/ytdl/analyze
        if (url.startsWith('/api/ytdl/analyze')) {
          const handleAnalyzeUrl = (mediaUrl: string) => {
            if (!mediaUrl) {
              res.statusCode = 400
              res.end(JSON.stringify({ error: 'Missing media URL' }))
              return
            }

            const ytdlpBin = findYtDlpBinary()
            const args = [
              '--dump-single-json',
              '--flat-playlist',
              '--no-warnings',
              '--js-runtimes',
              'node',
              mediaUrl,
            ]

            const proc = spawn(ytdlpBin, args)
            let stdoutData = ''
            let stderrData = ''

            proc.stdout.on('data', (chunk) => {
              stdoutData += chunk
            })
            proc.stderr.on('data', (chunk) => {
              stderrData += chunk
            })

            proc.on('close', (code) => {
              if (code !== 0) {
                res.statusCode = 500
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: stderrData || `yt-dlp exited with code ${code}` }))
                return
              }

              try {
                const info = JSON.parse(stdoutData)
                const isPlaylist = info._type === 'playlist' || Array.isArray(info.entries)

                if (isPlaylist) {
                  const playlistId = info.id || 'playlist'
                  const playlistTitle = info.title || `Playlist (${playlistId})`
                  const author = info.uploader || info.channel || 'YouTube Creator'
                  const entries = (info.entries || []).filter((e: any) => Boolean(e && e.id))

                  const items = entries.map((entry: any, idx: number) => {
                    const vId = entry.id
                    const title = entry.title || `${playlistTitle} — Part ${idx + 1}`
                    const itemAuthor = entry.uploader || entry.channel || author
                    const duration = typeof entry.duration === 'number' ? entry.duration : 0
                    const thumb =
                      entry.thumbnails?.[0]?.url ||
                      `https://i.ytimg.com/vi/${vId}/hqdefault.jpg`
                    const estimatedBytes = duration > 0 ? duration * 180 * 1024 : 35 * 1024 * 1024

                    return {
                      id: vId,
                      index: idx + 1,
                      title,
                      author: itemAuthor,
                      durationSeconds: duration,
                      thumbnailUrl: thumb,
                      sourceUrl: entry.url || `https://www.youtube.com/watch?v=${vId}`,
                      status: 'queued',
                      progress: {
                        percent: 0,
                        downloadedBytes: 0,
                        totalBytes: estimatedBytes,
                        speedBytesPerSec: 0,
                        etaSeconds: null,
                        currentStage: 'Pending in queue',
                      },
                      jobId: `job-yt-pl-${playlistId}-${idx + 1}`,
                      estimatedSizeBytes: estimatedBytes,
                    }
                  })

                  const result = {
                    id: playlistId,
                    title: playlistTitle,
                    author,
                    playlistUrl: info.webpage_url || mediaUrl,
                    itemCount: items.length,
                    items,
                    isPlaylist: true,
                  }

                  res.setHeader('Content-Type', 'application/json')
                  res.end(JSON.stringify(result))
                } else {
                  // Single video
                  const videoId = info.id || 'video'
                  const title = info.title || `YouTube Video (${videoId})`
                  const author = info.uploader || info.channel || 'YouTube Creator'
                  const duration = typeof info.duration === 'number' ? info.duration : 0
                  const thumb =
                    info.thumbnail ||
                    info.thumbnails?.[0]?.url ||
                    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`

                  const formats = [
                    { format: 'mp4', quality: '1080p', container: 'mp4', hasAudio: true, hasVideo: true, resolution: '1920x1080' },
                    { format: 'mp4', quality: '720p', container: 'mp4', hasAudio: true, hasVideo: true, resolution: '1280x720' },
                    { format: 'mp4', quality: '480p', container: 'mp4', hasAudio: true, hasVideo: true, resolution: '854x480' },
                    { format: 'mp3', quality: 'audio', container: 'mp3', hasAudio: true, hasVideo: false, resolution: 'Audio Only' },
                  ]

                  const metadata = {
                    id: videoId,
                    title,
                    author,
                    durationSeconds: duration,
                    thumbnailUrl: thumb,
                    sourceUrl: info.webpage_url || mediaUrl,
                    provider: 'youtube',
                    isPlaylist: false,
                    availableFormats: formats,
                    description: info.description || '',
                  }

                  res.setHeader('Content-Type', 'application/json')
                  res.end(JSON.stringify(metadata))
                }
              } catch (err: unknown) {
                res.statusCode = 500
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
              }
            })
          }

          if (req.method === 'GET') {
            const parsedUrl = new URL(url, 'http://localhost')
            const target = parsedUrl.searchParams.get('url') || ''
            handleAnalyzeUrl(target)
          } else if (req.method === 'POST') {
            let bodyStr = ''
            req.on('data', (c) => { bodyStr += c })
            req.on('end', () => {
              try {
                const body = JSON.parse(bodyStr || '{}')
                handleAnalyzeUrl(body.url)
              } catch {
                res.statusCode = 400
                res.end(JSON.stringify({ error: 'Invalid JSON body' }))
              }
            })
          }
          return
        }

        // Endpoint: /api/ytdl/download (POST - SSE stream)
        if (url === '/api/ytdl/download' && req.method === 'POST') {
          let bodyStr = ''
          req.on('data', (c) => { bodyStr += c })
          req.on('end', () => {
            try {
              const body = JSON.parse(bodyStr || '{}')
              const {
                jobId,
                url: targetMediaUrl,
                outputFolder,
                filename,
                quality,
                format,
                audioOnly,
                bandwidthCapKbps,
              } = body

              if (!targetMediaUrl || !jobId) {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: 'Missing jobId or target URL' }))
                return
              }

              const targetFolder = outputFolder ? path.resolve(outputFolder) : path.resolve('Downloads/Media')
              if (!fs.existsSync(targetFolder)) {
                fs.mkdirSync(targetFolder, { recursive: true })
              }

              const safeBaseName = filename || '%(title)s.%(ext)s'
              const outputPattern = path.join(targetFolder, safeBaseName)

              const ytdlpBin = findYtDlpBinary()
              const ffmpegDir = findFFmpegLocation()

              const args = [
                '--newline',
                '--no-playlist',
                '--progress-template',
                'PROGRESS:%(progress._percent_str)s|%(progress._speed_str)s|%(progress._total_bytes_str)s|%(progress.eta)s',
                '--js-runtimes',
                'node',
              ]

              if (ffmpegDir) {
                args.push('--ffmpeg-location', ffmpegDir)
              }

              if (bandwidthCapKbps && Number(bandwidthCapKbps) > 0) {
                args.push('--limit-rate', `${bandwidthCapKbps}K`)
              }

              if (audioOnly) {
                args.push('-x', '--audio-format', format === 'mp3' ? 'mp3' : 'm4a')
              } else {
                const maxHeight =
                  quality === '2160p'
                    ? 2160
                    : quality === '1440p'
                      ? 1440
                      : quality === '1080p'
                        ? 1080
                        : quality === '720p'
                          ? 720
                          : quality === '480p'
                            ? 480
                            : 1080

                args.push(
                  '-f',
                  `bestvideo[height<=${maxHeight}]+bestaudio/best[height<=${maxHeight}]/best`,
                  '--merge-output-format',
                  format || 'mp4',
                )
              }

              args.push('-o', outputPattern, targetMediaUrl)

              // Set up SSE headers
              res.setHeader('Content-Type', 'text/event-stream')
              res.setHeader('Cache-Control', 'no-cache')
              res.setHeader('Connection', 'keep-alive')
              res.setHeader('Access-Control-Allow-Origin', '*')

              const proc = spawn(ytdlpBin, args)
              activeYtdlProcesses.set(jobId, proc)

              const sendEvent = (data: any) => {
                try {
                  res.write(`data: ${JSON.stringify(data)}\n\n`)
                } catch {
                  // ignore
                }
              }

              sendEvent({
                type: 'started',
                jobId,
                message: 'Starting YouTube media download...',
              })

              let lastPercent = 0
              let destinationFile = ''

              proc.stdout.on('data', (chunk) => {
                const text = chunk.toString()
                const lines = text.split(/\r?\n/)

                for (const line of lines) {
                  if (line.includes('Destination:')) {
                    const destMatch = line.match(/Destination:\s*(.+)$/)
                    if (destMatch) {
                      destinationFile = destMatch[1].trim()
                    }
                  }

                  if (line.startsWith('PROGRESS:')) {
                    const raw = line.slice(9)
                    const [pctStr, speedStr, bytesStr, etaStr] = raw.split('|')
                    const percent = parseFloat((pctStr || '0').replace('%', '').trim()) || lastPercent
                    lastPercent = percent
                    const speedBytesPerSec = parseUnitSize((speedStr || '').replace('/s', ''))
                    const totalBytes = parseUnitSize(bytesStr || '')
                    const etaSeconds = parseEtaSeconds(etaStr || '')
                    const downloadedBytes = totalBytes > 0 ? Math.round((totalBytes * percent) / 100) : 0

                    sendEvent({
                      type: 'progress',
                      jobId,
                      percent,
                      speedBytesPerSec,
                      downloadedBytes,
                      totalBytes,
                      etaSeconds,
                      currentStage: `Downloading: ${percent.toFixed(1)}%`,
                    })
                  }
                }
              })

              let stderrOutput = ''
              proc.stderr.on('data', (chunk) => {
                stderrOutput += chunk.toString()
              })

              proc.on('close', (code) => {
                activeYtdlProcesses.delete(jobId)

                if (code === 0) {
                  let finalPath = destinationFile
                  if (!finalPath || !fs.existsSync(finalPath)) {
                    finalPath = outputPattern
                  }

                  sendEvent({
                    type: 'completed',
                    jobId,
                    finalPath,
                  })
                  res.end()
                } else {
                  sendEvent({
                    type: 'failed',
                    jobId,
                    error: stderrOutput || `Process exited with code ${code}`,
                  })
                  res.end()
                }
              })

              res.on('close', () => {
                if (!res.writableEnded && activeYtdlProcesses.has(jobId)) {
                  const p = activeYtdlProcesses.get(jobId)
                  if (p && !p.killed) {
                    if (process.platform === 'win32' && p.pid) {
                      spawn('taskkill', ['/pid', String(p.pid), '/f', '/t'])
                    } else {
                      p.kill('SIGTERM')
                    }
                  }
                  activeYtdlProcesses.delete(jobId)
                }
              })
            } catch (err: unknown) {
              res.statusCode = 500
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })
          return
        }

        // Endpoint: /api/storage/health
        if (url === '/api/storage/health' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ status: 'ok', serverFs: true }))
          return
        }

        // Endpoint: /api/storage/disk-stats (GET or POST)
        if (url.startsWith('/api/storage/disk-stats')) {
          try {
            let targetPath = ''
            if (req.method === 'GET') {
              const parsedUrl = new URL(url, 'http://localhost')
              targetPath = parsedUrl.searchParams.get('path') || ''
            }

            const resolvedPath = targetPath ? path.resolve(targetPath) : process.cwd()
            const root = path.parse(resolvedPath).root || process.cwd()

            let stat: ReturnType<typeof fs.statfsSync>
            try {
              if (fs.existsSync(resolvedPath)) {
                stat = fs.statfsSync(resolvedPath)
              } else {
                stat = fs.statfsSync(root)
              }
            } catch {
              stat = fs.statfsSync(root)
            }

            const bsize = stat.bsize || 4096
            const freeBytes = Number(stat.bavail ?? stat.bfree) * bsize
            const totalBytes = Number(stat.blocks) * bsize
            const usedBytes = Math.max(0, totalBytes - freeBytes)
            const driveLetter = root.replace(/[\/\\]$/, '')

            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                totalBytes,
                usedBytes,
                freeBytes,
                mountLabel: driveLetter ? `Local Drive (${driveLetter})` : 'System Local Drive',
              }),
            )
          } catch (err: unknown) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
          }
          return
        }

        // Endpoint: /api/storage/stat (POST)
        if (url === '/api/storage/stat' && req.method === 'POST') {
          let bodyStr = ''
          req.on('data', (chunk) => {
            bodyStr += chunk
          })
          req.on('end', () => {
            try {
              const body = JSON.parse(bodyStr || '{}')
              const filePath = path.resolve(body.path)
              if (fs.existsSync(filePath)) {
                const stat = fs.statSync(filePath)
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ exists: true, size: stat.size }))
              } else {
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ exists: false, size: 0 }))
              }
            } catch (err: unknown) {
              res.statusCode = 500
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })
          return
        }

        // Endpoint: /api/storage/write-chunk (POST)
        if (url === '/api/storage/write-chunk' && req.method === 'POST') {
          const rawTarget = req.headers['x-target-path'] as string
          const append = req.headers['x-append'] === 'true'

          if (!rawTarget) {
            res.statusCode = 400
            res.end(JSON.stringify({ error: 'Missing x-target-path header' }))
            return
          }

          const targetPath = path.resolve(decodeURIComponent(rawTarget))
          const chunks: Buffer[] = []

          req.on('data', (c) => chunks.push(c))
          req.on('end', () => {
            try {
              const data = Buffer.concat(chunks)
              const parentDir = path.dirname(targetPath)
              if (!fs.existsSync(parentDir)) {
                fs.mkdirSync(parentDir, { recursive: true })
              }

              if (append && fs.existsSync(targetPath)) {
                fs.appendFileSync(targetPath, data)
              } else {
                fs.writeFileSync(targetPath, data)
              }

              const finalSize = fs.statSync(targetPath).size
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: true, size: finalSize }))
            } catch (err: unknown) {
              res.statusCode = 500
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })
          return
        }

        // Endpoint: /api/storage/rename (POST)
        if (url === '/api/storage/rename' && req.method === 'POST') {
          let bodyStr = ''
          req.on('data', (chunk) => {
            bodyStr += chunk
          })
          req.on('end', () => {
            try {
              const body = JSON.parse(bodyStr || '{}')
              const sourcePath = path.resolve(body.sourcePath)
              const destPath = path.resolve(body.destinationPath)

              if (!fs.existsSync(sourcePath)) {
                res.statusCode = 404
                res.end(JSON.stringify({ error: `Source file not found: ${sourcePath}` }))
                return
              }

              const destDir = path.dirname(destPath)
              if (!fs.existsSync(destDir)) {
                fs.mkdirSync(destDir, { recursive: true })
              }

              if (fs.existsSync(destPath)) {
                fs.unlinkSync(destPath)
              }

              fs.renameSync(sourcePath, destPath)
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: true, path: destPath }))
            } catch (err: unknown) {
              res.statusCode = 500
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })
          return
        }

        // Endpoint: /api/storage/delete (POST)
        if (url === '/api/storage/delete' && req.method === 'POST') {
          let bodyStr = ''
          req.on('data', (chunk) => {
            bodyStr += chunk
          })
          req.on('end', () => {
            try {
              const body = JSON.parse(bodyStr || '{}')
              const filePath = path.resolve(body.path)
              if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath)
              }
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: true }))
            } catch (err: unknown) {
              res.statusCode = 500
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })
          return
        }

        // Endpoint: /api/storage/resolve-collision (POST)
        if (url === '/api/storage/resolve-collision' && req.method === 'POST') {
          let bodyStr = ''
          req.on('data', (chunk) => {
            bodyStr += chunk
          })
          req.on('end', () => {
            try {
              const body = JSON.parse(bodyStr || '{}')
              const targetPath = path.resolve(body.targetPath)
              const policy = body.policy || 'rename'

              if (!fs.existsSync(targetPath)) {
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ finalPath: targetPath, shouldSkip: false }))
                return
              }

              if (policy === 'overwrite') {
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ finalPath: targetPath, shouldSkip: false }))
                return
              }

              if (policy === 'skip') {
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ finalPath: targetPath, shouldSkip: true }))
                return
              }

              // policy === 'rename'
              const dir = path.dirname(targetPath)
              const ext = path.extname(targetPath)
              const base = path.basename(targetPath, ext)

              let counter = 1
              let candidatePath = path.join(dir, `${base} (${counter})${ext}`)
              while (fs.existsSync(candidatePath) && counter < 1000) {
                counter++
                candidatePath = path.join(dir, `${base} (${counter})${ext}`)
              }

              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ finalPath: candidatePath, shouldSkip: false }))
            } catch (err: unknown) {
              res.statusCode = 500
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
            }
          })
          return
        }

        // Endpoint: /api/storage/read-file (GET)
        if (url.startsWith('/api/storage/read-file') && req.method === 'GET') {
          try {
            const parsedUrl = new URL(url, 'http://localhost')
            const target = parsedUrl.searchParams.get('path')
            if (!target) {
              res.statusCode = 400
              res.end('Missing path parameter')
              return
            }
            const filePath = path.resolve(target)
            if (!fs.existsSync(filePath)) {
              res.statusCode = 404
              res.end('File not found')
              return
            }
            const stream = fs.createReadStream(filePath)
            res.setHeader('Content-Type', 'application/octet-stream')
            stream.pipe(res)
          } catch (err: unknown) {
            res.statusCode = 500
            res.end(err instanceof Error ? err.message : String(err))
          }
          return
        }

        // Endpoint: /api/storage/proxy-media (GET)
        if (url.startsWith('/api/storage/proxy-media') && req.method === 'GET') {
          try {
            const parsedUrl = new URL(url, 'http://localhost')
            const targetUrl = parsedUrl.searchParams.get('url')
            if (!targetUrl) {
              res.statusCode = 400
              res.end('Missing url parameter')
              return
            }

            const forwardHeaders: Record<string, string> = {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            }
            if (req.headers['range']) {
              forwardHeaders['range'] = req.headers['range'] as string
            }

            const fetchRes = await fetch(targetUrl, { headers: forwardHeaders })
            res.statusCode = fetchRes.status
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('Access-Control-Allow-Headers', '*')
            fetchRes.headers.forEach((v, k) => {
              if (['content-type', 'content-length', 'content-range', 'accept-ranges'].includes(k.toLowerCase())) {
                res.setHeader(k, v)
              }
            })

            if (fetchRes.body) {
              const reader = fetchRes.body.getReader()
              while (true) {
                const { done, value } = await reader.read()
                if (done) break
                res.write(value)
              }
            }
            res.end()
          } catch (err: unknown) {
            res.statusCode = 500
            res.end(err instanceof Error ? err.message : String(err))
          }
          return
        }

        next()
      })
    },
  }
}
