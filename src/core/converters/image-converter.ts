import sharp from 'sharp'
import type { Converter, ConversionResult, ImageParams } from '../types'

// sharp (libvips) can READ these; bmp is read-only (libvips cannot write bmp).
const READABLE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp']
// sharp can WRITE these (bmp/heic/svg excluded — those land in v2 via ImageMagick).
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

export class ImageConverter implements Converter {
  readonly directions = buildDirections()

  async convert(
    inputPath: string,
    targetExt: string,
    params: ImageParams | undefined,
    outputPath: string,
    _onProgress?: (fraction: number) => void
  ): Promise<ConversionResult> {
    const ext = targetExt.replace(/^\./, '').toLowerCase()
    let pipeline = sharp(inputPath)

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
        await pipeline.webp(opts).toFile(outputPath); break
      case 'avif':
        await pipeline.avif(opts).toFile(outputPath); break
      case 'gif':
        await pipeline.gif().toFile(outputPath); break
      case 'tif':
      case 'tiff':
        await pipeline.tiff().toFile(outputPath); break
      default:
        throw new Error(`sharp 暂不支持输出 .${ext}`)
    }
    return { outputPath }
  }
}
