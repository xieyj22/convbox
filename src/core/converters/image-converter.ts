import sharp from 'sharp'
import { rmSync } from 'node:fs'
import type { EnginePaths } from '../engine-locator'
import { readImage } from '../image-read'
import type { Converter, ConversionResult, ImageParams } from '../types'

// sharp (libvips) can READ these；bmp 经 ffmpeg 中转、svg/heic 直读（libheif 自带 heic 解码）。三者均为只读源。
const READABLE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg', 'heic']
// sharp can WRITE these (bmp/heic/svg excluded — ico 由 IcoConverter 单独封装)。
const WRITABLE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff']

function buildDirections(): Array<[string, string]> {
  const dirs: Array<[string, string]> = []
  for (const r of READABLE) {
    for (const w of WRITABLE) {
      if (r !== w) dirs.push([r, w])
    }
  }
  return dirs
}

// AVIF 默认 effort=2（sharp 默认 4）；2 是速度/画质甜点，编码快 ~2.3× 而画质几乎无损。
// 实测见 scripts/bench-large.ts：4K 图 effort4=689ms / effort2=303ms / effort0=162ms。
const AVIF_DEFAULT_EFFORT = 2

export class ImageConverter implements Converter {
  readonly directions = buildDirections()
  // engines 可选：仅用于 bmp 输入时 ffmpeg 解码（sharp 预编译版无 bmp 加载器）。
  constructor(private engines?: EnginePaths) {}

  async convert(
    inputPath: string,
    targetExt: string,
    params: ImageParams | undefined,
    outputPath: string,
    _onProgress?: (fraction: number) => void
  ): Promise<ConversionResult> {
    const ext = targetExt.replace(/^\./, '').toLowerCase()
    const { pipeline: initial, tmpPath } = readImage(inputPath, this.engines)
    try {
      let pipeline = initial

      if (params?.scale && params.scale > 0 && params.scale !== 1) {
        const meta = await pipeline.metadata()
        if (meta.width) pipeline = pipeline.resize(Math.round(meta.width * params.scale))
      }

      const opts: { quality?: number } = {}
      if (params?.quality !== undefined) opts.quality = params.quality

      switch (ext) {
        case 'jpg':
        case 'jpeg':
          await pipeline.jpeg(opts).toFile(outputPath); break
        case 'png':
          await pipeline.png().toFile(outputPath); break
        case 'webp':
          await pipeline.webp({ ...opts, ...(params?.effort !== undefined ? { effort: params.effort } : {}) }).toFile(outputPath); break
        case 'avif':
          await pipeline.avif({ ...opts, effort: params?.effort ?? AVIF_DEFAULT_EFFORT }).toFile(outputPath); break
        case 'gif':
          await pipeline.gif().toFile(outputPath); break
        case 'tif':
        case 'tiff':
          await pipeline.tiff().toFile(outputPath); break
        default:
          throw new Error(`sharp 暂不支持输出 .${ext}`)
      }
      return { outputPath }
    } finally {
      if (tmpPath) rmSync(tmpPath, { force: true })
    }
  }
}
