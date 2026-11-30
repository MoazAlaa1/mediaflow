export interface ProviderCapabilities {
  readonly canAnalyze: boolean
  readonly canDownload: boolean
  readonly canPauseResume: boolean
  readonly supportsPlaylists: boolean
  readonly requiresAuth: boolean
  readonly authMethods?: readonly ('none' | 'api_key' | 'oauth2')[]
  readonly supportedSchemes: readonly string[]
  readonly supportedMediaTypes: readonly ('video' | 'audio' | 'any')[]
  readonly complianceNotice?: string
}

export interface DownloadPermissionResult {
  readonly permitted: boolean
  readonly reason?: string
  readonly code?: 'PERMITTED' | 'RESTRICTED_PLATFORM' | 'AUTH_REQUIRED' | 'UNSUPPORTED_SCHEME'
}
