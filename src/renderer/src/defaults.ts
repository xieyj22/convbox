import { domainOf } from '../../shared/formats'
import type { ConversionParams } from '../../core/types'

// domainOf/Domain 自 shared re-export，供既有 import（如测试）保持兼容。
export { domainOf } from '../../shared/formats'
export type { Domain } from '../../shared/formats'

/** 弹窗添加文件的每域默认参数（高级参数仍走 ParamPanel 单类型流）。 */
export function defaultParams(ext: string): ConversionParams | undefined {
  switch (domainOf(ext)) {
    case 'image':
      return { quality: 80 }
    case 'video':
      return { encoder: 'x264', crf: 23, preset: 'medium', audioBitrate: '128k' }
    case 'audio':
      return { bitrate: '192k' }
    default: // doc / subtitle / 未知：无默认参数
      return undefined
  }
}
