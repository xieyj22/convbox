export type TaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled'

export interface ImageParams {
  quality?: number  // 1-100 for jpeg/webp/avif
  scale?: number    // resize factor e.g. 0.5
  effort?: number   // 编码努力度：avif 0-8（默认 2，甜点）、webp 0-6；越低越快
}

// 视频编码器单一来源:codec 字符串 / UI 标签 / CRF 上限 / av1 默认 CRF 集中于此,
// converter(组 -c:v/-crf 参数)与 ParamPanel(渲染下拉 + CRF max)共用,杜绝散落三处漂移。
export const VIDEO_ENCODERS = {
  x264: { codec: 'libx264', label: 'H.264 (x264 · 默认)', crfMax: 51 },
  x265: { codec: 'libx265', label: 'H.265 (x265 · 更高压缩)', crfMax: 51 },
  av1: { codec: 'libaom-av1', label: 'AV1 (libaom · 慢)', crfMax: 63, defaultCrf: 35 }
} as const
export type VideoEncoder = keyof typeof VIDEO_ENCODERS

export interface VideoParams {
  encoder?: VideoEncoder  // 默认 x264;hevc/av1 用已内置的 libx265/libaom-av1(av1 慢)
  crf?: number         // constant quality;上限见 VIDEO_ENCODERS[encoder].crfMax(x264/x265=51,av1=63)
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
