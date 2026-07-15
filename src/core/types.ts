export type TaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled'

export interface ImageParams {
  quality?: number  // 1-100 for jpeg/webp/avif
  scale?: number    // resize factor e.g. 0.5
}

export interface TargetSpec {
  targetExt: string
  params?: ImageParams
}

export interface ConversionResult {
  outputPath: string
}

export interface Converter {
  readonly directions: ReadonlyArray<readonly [string, string]>
  convert(
    inputPath: string,
    targetExt: string,
    params: ImageParams | undefined,
    outputPath: string
  ): Promise<ConversionResult>
}

export interface ProgressEvent {
  taskId: string
  status: TaskStatus
  progress: number  // 0-100
  outputs: string[]
  error?: string
}
