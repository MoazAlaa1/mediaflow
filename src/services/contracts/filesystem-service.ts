export interface StorageStats {
  totalBytes: number
  freeBytes: number
  usedBytes: number
  mountLabel: string
}

export interface FileSystemService {
  readonly isNative: boolean
  selectDirectory(initialPath?: string): Promise<string | null>
  getDefaultDownloadDir(): Promise<string>
  checkStorageStats(targetPath?: string): Promise<StorageStats>
  openInFolder(path: string): Promise<boolean>
}
