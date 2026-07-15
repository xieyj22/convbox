export type TaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled'

export interface ImageParams {
  quality?: number  // 1-100 for jpeg/webp/avif
  scale?: number    // resize factor e.g. 0.5
}

export interface VideoParams {
  crf?: number         // 0-51 constant quality (libx264)
  resolution?: number  // target width in px (height auto-kept)
  audioBitrate?: string // e.g. '128k'
}
export interface AudioParams {
  bitrate?: string     // e.g. '192k'
  sampleRate?: number  // e.g. 44100
}
export type ConversionParams = ImageParams | VideoParams | AudioParams

export interface TargetSpec {
  targetExt: string
  params?: ConversionParams
}

export interface Task {
  id: string
  inputPath: string
  sourceExt: string
  targets: TargetSpec[]
  status: TaskStatus
  progress: number
  outputs: string[]
  error?: string
}

export interface ConversionResult {
  outputPath: string
}

export interface Converter {
  readonly directions: ReadonlyArray<readonly [string, string]>
  convert(
    inputPath: string,
    targetExt: string,
    params: ConversionParams | undefined,
    outputPath: string,
    onProgress?: (fraction: number) => void
  ): Promise<ConversionResult>
}

export interface ProgressEvent {
  taskId: string
  status: TaskStatus
  progress: number  // 0-100
  outputs: string[]
  error?: string
}
