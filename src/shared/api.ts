import type { Task, ProgressEvent, TargetSpec } from '../core/types'

export interface FileEntry {
  path: string
  name: string
  size: number
  ext: string
}

export interface ConvboxApi {
  supportedTargets(srcExt: string): Promise<string[]>
  addTask(inputPath: string, sourceExt: string, targets: TargetSpec[]): Promise<string>
  snapshot(): Promise<Task[]>
  clearTerminal(): Promise<void>
  clearAll(): Promise<void>
  openPath(path: string): Promise<string>
  cancel(id: string): Promise<void>
  retry(id: string): Promise<void>
  pause(): Promise<void>
  resume(): Promise<void>
  setConcurrency(n: number): Promise<void>
  setOutDir(dir?: string): Promise<void>
  setOverwrite(v: boolean): Promise<void>
  chooseDirectory(): Promise<string | null>
  pickFiles(): Promise<string[]>
  pickFolder(): Promise<string | null>
  listFiles(folder: string, recursive: boolean): Promise<FileEntry[]>
  classifyPaths(paths: string[]): Promise<{ files: string[]; folders: string[] }>
  onProgress(cb: (e: ProgressEvent) => void): () => void
}

declare global {
  interface Window {
    convbox: ConvboxApi
  }
}
