import type { CollisionPolicy } from '@/domain/models/download-options'
import { sanitizeFilename } from '@/utils/url-validator'

export async function resolveFileCollision(
  targetPath: string,
  policy: CollisionPolicy,
  checkExists: (path: string) => Promise<boolean>,
): Promise<{ finalPath: string; shouldSkip: boolean }> {
  const exists = await checkExists(targetPath)
  if (!exists) {
    return { finalPath: targetPath, shouldSkip: false }
  }

  if (policy === 'overwrite') {
    return { finalPath: targetPath, shouldSkip: false }
  }

  if (policy === 'skip') {
    return { finalPath: targetPath, shouldSkip: true }
  }

  // policy === 'rename'
  // Split folder, basename, and extension
  const lastSlash = Math.max(targetPath.lastIndexOf('/'), targetPath.lastIndexOf('\\'))
  const dir = lastSlash >= 0 ? targetPath.slice(0, lastSlash + 1) : ''
  const fullFilename = lastSlash >= 0 ? targetPath.slice(lastSlash + 1) : targetPath

  const lastDot = fullFilename.lastIndexOf('.')
  const baseName = lastDot > 0 ? fullFilename.slice(0, lastDot) : fullFilename
  const ext = lastDot > 0 ? fullFilename.slice(lastDot) : ''

  let counter = 1
  while (counter < 1000) {
    const candidateName = `${baseName} (${counter})${ext}`
    const candidatePath = `${dir}${candidateName}`
    const candidateExists = await checkExists(candidatePath)
    if (!candidateExists) {
      return { finalPath: candidatePath, shouldSkip: false }
    }
    counter++
  }

  // Fallback if thousands exist
  const uniqueId = Date.now().toString(36)
  return { finalPath: `${dir}${baseName}_${uniqueId}${ext}`, shouldSkip: false }
}

export function buildSafeFilename(
  title: string,
  id: string,
  quality: string,
  format: string,
  template = '{title} [{id}] [{quality}].{ext}',
): string {
  const sanitizedTitle = sanitizeFilename(title)
  const sanitizedId = sanitizeFilename(id)
  const sanitizedQuality = sanitizeFilename(quality)
  const sanitizedExt = sanitizeFilename(format)

  let result = template
    .replace('{title}', sanitizedTitle)
    .replace('{id}', sanitizedId)
    .replace('{quality}', sanitizedQuality)
    .replace('{ext}', sanitizedExt)

  if (!result.endsWith(`.${sanitizedExt}`)) {
    result = `${result}.${sanitizedExt}`
  }

  return sanitizeFilename(result)
}
