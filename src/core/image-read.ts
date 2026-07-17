import sharp from 'sharp'
import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { EnginePaths } from './engine-locator'

export interface ReadResult {
  pipeline: sharp.Sharp
  /** bmp 源经 ffmpeg 中转产生的临时 png；调用方 finally 删除。直读时为 undefined。 */
  tmpPath?: string
}

/**
 * 读图像为 sharp pipeline。bmp 多数预编译版 sharp 无加载器→经 ffmpeg 解码成临时 png；
 * 其余（jpg/png/webp/avif/gif/tif/svg/heic）sharp 直读（libheif 自带 heic 解码）。
 */
export function readImage(inputPath: string, engines?: EnginePaths): ReadResult {
  const isBmp = inputPath.toLowerCase().endsWith('.bmp')
  if (!isBmp) return { pipeline: sharp(inputPath) }
  if (!engines) throw new Error('读取 .bmp 需要 ffmpeg 引擎但未注入')
  const tmp = join(tmpdir(), `convbox-bmp-${process.pid}-${Math.round(performance.now())}.png`)
  const r = spawnSync(engines.ffmpeg, ['-y', '-i', inputPath, tmp], { encoding: 'utf8' })
  if (r.status !== 0 || !existsSync(tmp)) {
    throw new Error(`.bmp 解码失败（ffmpeg）：${r.stderr?.slice(-300) ?? 'unknown'}`)
  }
  return { pipeline: sharp(tmp), tmpPath: tmp }
}

/** 读图 → PNG buffer（IcoConverter 用）。内部清理 bmp 临时文件。 */
export async function toPngBuffer(inputPath: string, engines?: EnginePaths): Promise<Buffer> {
  const { pipeline, tmpPath } = readImage(inputPath, engines)
  try {
    return await pipeline.png().toBuffer()
  } finally {
    if (tmpPath) rmSync(tmpPath, { force: true })
  }
}
