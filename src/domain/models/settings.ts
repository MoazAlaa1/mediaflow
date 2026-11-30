import { z } from 'zod'

export const ThemeModeSchema = z.enum(['dark', 'light', 'system'])
export type ThemeMode = z.infer<typeof ThemeModeSchema>

export const CollisionPolicySchema = z.enum(['rename', 'overwrite', 'skip'])

export const MediaFormatSchema = z.enum(['mp4', 'mkv', 'webm', 'mp3', 'm4a', 'flac', 'opus'])

export const QualityPresetSchema = z.enum([
  'best',
  '2160p',
  '1440p',
  '1080p',
  '720p',
  '480p',
  '360p',
  '320kbps',
  '256kbps',
  '128kbps',
])

export const SubtitlesPreferenceSchema = z.enum(['none', 'embed', 'srt'])

export const GeneralSettingsSchema = z.object({
  theme: ThemeModeSchema.default('dark'),
  language: z.string().default('en'),
  startMinimized: z.boolean().default(false),
  autostart: z.boolean().default(false),
})

export const DownloadSettingsSchema = z.object({
  defaultFolder: z.string().min(1, 'Default folder path is required').default('Downloads/Media'),
  filenameTemplate: z.string().min(1).default('{title} [{id}] [{quality}].{ext}'),
  collisionBehavior: CollisionPolicySchema.default('rename'),
  autoStartDownloads: z.boolean().default(true),
})

export const MediaSettingsSchema = z.object({
  defaultFormat: MediaFormatSchema.default('mp4'),
  defaultQuality: QualityPresetSchema.default('1080p'),
  audioOnly: z.boolean().default(false),
  subtitlesPreference: SubtitlesPreferenceSchema.default('none'),
})

export const PerformanceSettingsSchema = z.object({
  maxSimultaneousJobs: z.number().int().min(1).max(10).default(3),
  perJobConnections: z.number().int().min(1).max(16).default(4),
  bandwidthCapKbps: z.number().int().min(0).default(0), // 0 = unlimited
})

export const NetworkSettingsSchema = z.object({
  timeoutSeconds: z.number().int().min(5).max(300).default(30),
  retryCount: z.number().int().min(0).max(10).default(3),
  retryBackoff: z.enum(['exponential', 'linear', 'none']).default('exponential'),
})

export const NotificationSettingsSchema = z.object({
  notifyOnCompletion: z.boolean().default(true),
  notifyOnFailure: z.boolean().default(true),
  soundEnabled: z.boolean().default(false),
})

export const StorageSettingsSchema = z.object({
  autoClearCompletedDays: z.number().int().min(0).max(365).default(30),
  cleanQueueOnExit: z.boolean().default(false),
})

export const AdvancedSettingsSchema = z.object({
  debugLogs: z.boolean().default(false),
  userAgent: z.string().default('Mozilla/5.0 (Windows NT 10.0; Win64; x64) MediaDownloader/1.0'),
  useMockAdapterInDev: z.boolean().default(true),
})

export const AppSettingsSchema = z.object({
  general: GeneralSettingsSchema,
  downloads: DownloadSettingsSchema,
  media: MediaSettingsSchema,
  performance: PerformanceSettingsSchema,
  network: NetworkSettingsSchema,
  notifications: NotificationSettingsSchema,
  storage: StorageSettingsSchema,
  advanced: AdvancedSettingsSchema,
})

export type AppSettings = z.infer<typeof AppSettingsSchema>

export const DEFAULT_APP_SETTINGS: AppSettings = {
  general: {
    theme: 'dark',
    language: 'en',
    startMinimized: false,
    autostart: false,
  },
  downloads: {
    defaultFolder: 'Downloads/Media',
    filenameTemplate: '{title} [{id}] [{quality}].{ext}',
    collisionBehavior: 'rename',
    autoStartDownloads: true,
  },
  media: {
    defaultFormat: 'mp4',
    defaultQuality: '1080p',
    audioOnly: false,
    subtitlesPreference: 'none',
  },
  performance: {
    maxSimultaneousJobs: 3,
    perJobConnections: 4,
    bandwidthCapKbps: 0,
  },
  network: {
    timeoutSeconds: 30,
    retryCount: 3,
    retryBackoff: 'exponential',
  },
  notifications: {
    notifyOnCompletion: true,
    notifyOnFailure: true,
    soundEnabled: false,
  },
  storage: {
    autoClearCompletedDays: 30,
    cleanQueueOnExit: false,
  },
  advanced: {
    debugLogs: false,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MediaDownloader/1.0',
    useMockAdapterInDev: true,
  },
}

export const DEFAULT_SETTINGS = DEFAULT_APP_SETTINGS

