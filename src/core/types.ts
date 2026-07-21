export type TaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled'

export interface ImageParams {
  quality?: number  // 1-100 for jpeg/webp/avif
  scale?: number    // resize factor e.g. 0.5
  effort?: number   // 编码努力度：avif 0-8（默认 2，甜点）、webp 0-6；越低越快
}

export interface VideoParams {
  encoder?: 'x264' | 'x265' | 'av1'  // 默认 x264;hevc/av1 用已内置的 libx265/libaom-av1(av1 慢)
  crf?: number         // 0-51 constant quality (libx264/x265);av1 0-63
  resolution?: number  // target width in px (height auto-kept)
  audioBitrate?: string // e.g. '128k'
  preset?: string      // x264/x265 预设 ultrafast→veryslow；默认 medium，长视频批处理可选 fast/veryfast 提速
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
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult>
}

export interface ProgressEvent {
  taskId: string
  status: TaskStatus
  progress: number  // 0-100
  outputs: string[]
  error?: string
}
