// 全格式域定义：core 转换器与 renderer UI 共用的唯一来源（DRY）。
// 改格式清单只改这里，domainOf / defaults / FormatsPanel / converters 自动跟进。

export const IMAGE = [
  'jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg', 'heic'
] as const
export const VIDEO = ['mp4', 'mkv', 'mov', 'avi', 'ts', 'webm'] as const
export const AUDIO = ['mp3', 'wav', 'm4a', 'flac', 'ogg', 'opus', 'aac'] as const
export const DOC = [
  'md', 'html', 'epub', 'txt', 'latex', 'rst', 'org', 'typst', 'ipynb', 'asciidoc'
] as const
// 原生 Office 簇:soffice 接管互转 + 簇 -> pdf;pandoc 仅能读写前 4 个(docx/pptx/odt/rtf)做文本桥
export const OFFICE = ['docx', 'pptx', 'odt', 'rtf', 'xlsx', 'ods', 'odp', 'csv'] as const
// 仅含本 build ffmpeg 实测可编解码的字幕格式（microdvd/.sub 无编码器，不可写，故不含）。
export const SUBTITLE = ['srt', 'vtt', 'ass', 'ssa'] as const

export type Domain = 'image' | 'video' | 'audio' | 'doc' | 'office' | 'subtitle' | null

const norm = (e: string) => e.replace(/^\./, '').toLowerCase()

export function domainOf(ext: string): Domain {
  const e = norm(ext)
  if ((IMAGE as readonly string[]).includes(e)) return 'image'
  if ((VIDEO as readonly string[]).includes(e)) return 'video'
  if ((AUDIO as readonly string[]).includes(e)) return 'audio'
  if ((OFFICE as readonly string[]).includes(e)) return 'office'
  if ((DOC as readonly string[]).includes(e)) return 'doc'
  if ((SUBTITLE as readonly string[]).includes(e)) return 'subtitle'
  return null
}

// FormatsPanel 展示用：每域标签 + 该域全部已知格式（读或写均算"支持"）。
export const FORMAT_GROUPS: Array<{ name: string; formats: readonly string[] }> = [
  { name: '图片', formats: IMAGE },
  { name: '视频', formats: VIDEO },
  { name: '音频', formats: AUDIO },
  { name: '文档', formats: DOC },
  { name: 'Office', formats: OFFICE },
  { name: '字幕', formats: SUBTITLE }
]
