import { sanitizeFilename } from '@/utils/url-validator'

export interface FilenameTemplateVariables {
  title: string
  id: string
  quality?: string
  format?: string
  author?: string
  date?: string
  resolution?: string
  provider?: string
}

const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
])

/**
 * Strips path traversal sequences, null bytes, and Windows reserved names from a proposed filename.
 */
export function sanitizeStrictFilename(name: string): string {
  // Strip null bytes and control chars
  // eslint-disable-next-line no-control-regex
  let cleaned = name.replace(/\0/g, '').replace(/[\x00-\x1f\x7f]/g, '')

  // Strip path traversal sequences like ../ or ..\
  cleaned = cleaned.replace(/(?:\.\.[/\\])+/g, '')

  // Strip remaining double dots
  cleaned = cleaned.replace(/\.\.+/g, '.')

  // Replace remaining slashes with underscore
  cleaned = cleaned.replace(/[/\\]/g, '_')

  // Strip leading dots and underscores (leaving letters/digits/clean characters)
  cleaned = cleaned.replace(/^[._]+/, '')

  // Sanitize using url-validator general rules
  cleaned = sanitizeFilename(cleaned)

  // Check if stem is a Windows reserved name
  const lastDot = cleaned.lastIndexOf('.')
  const stem = (lastDot > 0 ? cleaned.slice(0, lastDot) : cleaned).trim().toUpperCase()

  if (WINDOWS_RESERVED_NAMES.has(stem)) {
    cleaned = `_${cleaned}`
  }

  // Ensure it does not end in dot or space (Windows restriction)
  cleaned = cleaned.replace(/[. ]+$/, '')

  return cleaned || 'media_download'
}

/**
 * Evaluates a filename template with variable interpolation and strict sanitization.
 */
export function renderFilenameTemplate(
  template: string,
  variables: FilenameTemplateVariables,
): string {
  const ext = (variables.format || 'mp4').toLowerCase().replace(/^\./, '')
  const safeExt = sanitizeStrictFilename(ext)
  const defaultDate = new Date().toISOString().split('T')[0]

  const safeTitle = sanitizeStrictFilename(variables.title || 'untitled')
  const safeId = sanitizeStrictFilename(variables.id || 'id')
  const safeQuality = sanitizeStrictFilename(variables.quality || 'default')
  const safeAuthor = sanitizeStrictFilename(variables.author || 'creator')
  const safeDate = sanitizeStrictFilename(variables.date || defaultDate)
  const safeResolution = sanitizeStrictFilename(variables.resolution || variables.quality || 'standard')
  const safeProvider = sanitizeStrictFilename(variables.provider || 'generic')

  let rendered = template
    .replace(/\{title\}/gi, safeTitle)
    .replace(/\{id\}/gi, safeId)
    .replace(/\{quality\}/gi, safeQuality)
    .replace(/\{ext\}/gi, safeExt)
    .replace(/\{format\}/gi, safeExt)
    .replace(/\{author\}/gi, safeAuthor)
    .replace(/\{date\}/gi, safeDate)
    .replace(/\{resolution\}/gi, safeResolution)
    .replace(/\{provider\}/gi, safeProvider)

  // Ensure proper extension
  if (!rendered.toLowerCase().endsWith(`.${safeExt.toLowerCase()}`)) {
    rendered = `${rendered}.${safeExt}`
  }

  return sanitizeStrictFilename(rendered)
}
