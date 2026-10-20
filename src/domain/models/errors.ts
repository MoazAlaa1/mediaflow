export type ErrorCategory =
  | 'network'
  | 'unsupported_source'
  | 'format_unavailable'
  | 'filesystem'
  | 'canceled'
  | 'validation'
  | 'process'
  | 'unknown'

export interface StructuredError {
  code: string
  category: ErrorCategory
  message: string
  details?: string
  retryable: boolean
  timestamp: string
}

export class DownloadDomainError extends Error {
  public readonly structuredError: StructuredError

  constructor(
    message: string,
    category: ErrorCategory = 'unknown',
    code = 'ERR_DOWNLOAD',
    retryable = false,
    details?: string,
  ) {
    super(message)
    this.name = 'DownloadDomainError'
    this.structuredError = {
      code,
      category,
      message,
      details,
      retryable,
      timestamp: new Date().toISOString(),
    }
  }
}
