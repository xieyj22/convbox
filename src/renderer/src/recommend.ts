const PREFERENCE: Record<string, string[]> = {
  bmp: ['png'],
  svg: ['png'],
  tif: ['png'],
  tiff: ['png'],
  png: ['webp'],
  jpg: ['webp'],
  jpeg: ['webp'],
  gif: ['png'],
  webp: ['png'],
  avif: ['png'],
  // 音频默认推荐到最通用的 mp3
  wav: ['mp3'],
  flac: ['mp3'],
  aac: ['mp3'],
  m4a: ['mp3'],
  ogg: ['mp3'],
  opus: ['mp3'],
  // 视频默认推荐到最通用的 mp4
  mov: ['mp4'],
  avi: ['mp4'],
  ts: ['mp4'],
  mkv: ['mp4'],
  webm: ['mp4'],
  // 文档：html→pdf 最常见
  html: ['pdf'],
  // heic（iPhone 照片）→ 最通用的 jpg
  heic: ['jpg'],
  // 字幕互通偏好
  srt: ['vtt'],
  vtt: ['srt'],
  ass: ['srt'],
  ssa: ['srt'],
  sub: ['srt']
}

/**
 * Pick a sensible default target extension for a dropped source,
 * given what the registry actually supports. Returns null if nothing
 * is supported for this source.
 */
export function recommendTarget(srcExt: string, supported: string[]): string | null {
  const ext = srcExt.replace(/^\./, '').toLowerCase()
  for (const p of PREFERENCE[ext] ?? []) {
    if (supported.includes(p)) return p
  }
  return supported[0] ?? null
}
