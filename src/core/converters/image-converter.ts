import sharp from 'sharp'
import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { EnginePaths } from '../engine-locator'
import type { Converter, ConversionResult, ImageParams } from '../types'

// sharp (libvips) can READ these；bmp 多数预编译版无加载器→经 ffmpeg 解码，svg 经 sharp 栅格化。两者均为只读源。
const READABLE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg']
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

// AVIF 默认 effort=2（sharp 默认 4）；2 是速度/画质甜点，编码快 ~2.3× 而画质几乎无损。
// 实测见 scripts/bench-large.ts：4K 图 effort4=689ms / effort2=303ms / effort0=162ms。
const AVIF_DEFAULT_EFFORT = 2

export class ImageConverter implements Converter {
  readonly directions = buildDirections()
  // engines 可选：仅用于 bmp 输入时 ffmpeg 解码（sharp 预编译版无 bmp 加载器）。
  constructor(private engines?: EnginePaths) {}

  private decodeBmp(inputPath: string): string {
    if (!this.engines) throw new Error('读取 .bmp 需要 ffmpeg 引擎但未注入')
    const tmp = join(tmpdir(), `convbox-bmp-${process.pid}-${Math.round(performance.now())}.png`)
    const r = spawnSync(this.engines.ffmpeg, ['-y', '-i', inputPath, tmp], { encoding: 'utf8' })
    if (r.status !== 0 || !existsSync(tmp)) {
      throw new Error(`.bmp 解码失败（ffmpeg）：${r.stderr?.slice(-300) ?? 'unknown'}`)
    }
    return tmp
  }

  async convert(
    inputPath: string,
    targetExt: string,
    params: ImageParams | undefined,
    outputPath: string,
    _onProgress?: (fraction: number) => void
  ): Promise<ConversionResult> {
    const ext = targetExt.replace(/^\./, '').toLowerCase()

    // bmp 源：sharp 读不了，先 ffmpeg 解码成临时 png
    const isBmp = inputPath.toLowerCase().endsWith('.bmp')
    const src = isBmp ? this.decodeBmp(inputPath) : inputPath
    try {
      let pipeline = sharp(src)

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
      if (isBmp) rmSync(src, { force: true })
    }
  }
}
