import type { ConversionParams } from '../../core/types'

const IMAGE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg']
const VIDEO = ['mp4', 'mkv', 'mov', 'avi', 'ts', 'flv', 'webm']
const AUDIO = ['mp3', 'wav', 'm4a', 'flac', 'ogg', 'opus', 'aac']
const DOC = ['md', 'html', 'docx', 'epub', 'rtf', 'txt', 'latex']

export type Domain = 'image' | 'video' | 'audio' | 'doc' | null

export function domainOf(ext: string): Domain {
  const e = ext.replace(/^\./, '').toLowerCase()
  if (IMAGE.includes(e)) return 'image'
  if (VIDEO.includes(e)) return 'video'
  if (AUDIO.includes(e)) return 'audio'
  if (DOC.includes(e)) return 'doc'
  return null
}

/** 弹窗添加文件的每域默认参数（高级参数仍走 ParamPanel 单类型流）。 */
export function defaultParams(ext: string): ConversionParams | undefined {
  switch (domainOf(ext)) {
    case 'image':
      return { quality: 80 }
    case 'video':
      return { crf: 23, preset: 'medium', audioBitrate: '128k' }
    case 'audio':
      return { bitrate: '192k' }
    default:
      return undefined
  }
}
