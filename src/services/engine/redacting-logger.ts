const SENSITIVE_KEY_PATTERNS = [
  /token/i,
  /auth/i,
  /cookie/i,
  /secret/i,
  /password/i,
  /api[_-]?key/i,
  /credential/i,
  /bearer/i,
  /session/i,
]

const SENSITIVE_STRING_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  { regex: /Bearer\s+[a-zA-Z0-9_\-.~+/]+=*/gi, replacement: 'Bearer [REDACTED]' },
  { regex: /(access_token|auth_token|token|api_key|apiKey|secret|password)=([a-zA-Z0-9_\-.~%]+)/gi, replacement: '$1=[REDACTED]' },
  { regex: /Cookie:\s*[^;\r\n]+(;[^\r\n]*)?/gi, replacement: 'Cookie: [REDACTED]' },
  { regex: /Authorization:\s*([^\s,;]+(\s+[^\s,;]+)?)/gi, replacement: 'Authorization: [REDACTED]' },
]

/**
 * Sanitizes a string by redacting authorization headers, bearer tokens, cookies, and secret queries.
 */
export function redactSensitiveString(text: string): string {
  if (!text) return text
  let result = text
  for (const { regex, replacement } of SENSITIVE_STRING_PATTERNS) {
    result = result.replace(regex, replacement)
  }
  return result
}

/**
 * Recursively deep-redacts sensitive keys and values from objects, arrays, and error structures.
 */
export function redactSensitiveData<T>(input: T): T {
  if (input === null || input === undefined) {
    return input
  }

  if (typeof input === 'string') {
    return redactSensitiveString(input) as unknown as T
  }

  if (typeof input !== 'object') {
    return input
  }

  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveData(item)) as unknown as T
  }

  const sanitized: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    const isKeySensitive = SENSITIVE_KEY_PATTERNS.some((p) => p.test(key))
    if (isKeySensitive) {
      sanitized[key] = '[REDACTED]'
    } else {
      sanitized[key] = redactSensitiveData(val)
    }
  }

  return sanitized as T
}

export interface StructuredLogEntry {
  id: string
  timestamp: string
  level: 'info' | 'warn' | 'error' | 'debug'
  context: string
  message: string
  details?: Record<string, unknown>
}

/**
 * Structured rotating logger with automatic credential redaction and memory bounding.
 */
export class RedactingLogger {
  private logBuffer: StructuredLogEntry[] = []
  private readonly maxEntries: number

  constructor(maxEntries = 300) {
    this.maxEntries = maxEntries
  }

  public log(
    level: 'info' | 'warn' | 'error' | 'debug',
    context: string,
    message: string,
    details?: Record<string, unknown>,
  ): StructuredLogEntry {
    const entry: StructuredLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      context: redactSensitiveString(context),
      message: redactSensitiveString(message),
      details: details ? redactSensitiveData(details) : undefined,
    }

    this.logBuffer.push(entry)
    if (this.logBuffer.length > this.maxEntries) {
      this.logBuffer.shift()
    }

    return entry
  }

  public getRecentLogs(): StructuredLogEntry[] {
    return [...this.logBuffer]
  }

  public clear(): void {
    this.logBuffer = []
  }

  public exportJson(): string {
    return JSON.stringify(this.logBuffer, null, 2)
  }
}
