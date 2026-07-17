import { writeFileSync } from 'node:fs'
import type { EnginePaths } from '../engine-locator'
import { toPngBuffer } from '../image-read'
import type { Converter, ConversionResult } from '../types'

// 所有 sharp 可读图像源均可作为 ico 输入（含 bmp 经 ffmpeg 中转、heic 解码）。
const SOURCES = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg', 'heic']

function buildDirections(): Array<[string, string]> {
  return SOURCES.map((s) => [s, 'ico'] as [string, string])
}

/**
 * 把任意可读图像封装成 Windows ICO（PNG-based，Vista+ 通用，favicon 友好）。
 * 单图单尺寸（输入原尺寸）；多尺寸留后续。仅作写出目标，sharp 不读 ico。
 */
export class IcoConverter implements Converter {
  readonly directions = buildDirections()
  constructor(private engines?: EnginePaths) {}

  async convert(
    inputPath: string,
    _targetExt: string,
    _params: unknown,
    outputPath: string
  ): Promise<ConversionResult> {
    const png = await toPngBuffer(inputPath, this.engines)
    writeFileSync(outputPath, encodeIco(png))
    return { outputPath }
  }
}

/** ICO 容器：ICONDIR(6) + ICONDIRENTRY(16) + PNG payload。 */
function encodeIco(png: Buffer): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type = ICO
  header.writeUInt16LE(1, 4) // image count
  const entry = Buffer.alloc(16)
  entry.writeUInt8(0, 0)             // width (0 = 256)
  entry.writeUInt8(0, 1)             // height
  entry.writeUInt8(0, 2)             // color count (0 = ≥256)
  entry.writeUInt8(0, 3)             // reserved
  entry.writeUInt16LE(1, 4)          // color planes
  entry.writeUInt16LE(32, 6)         // bits per pixel
  entry.writeUInt32LE(png.length, 8) // image size
  entry.writeUInt32LE(22, 12)        // offset to image data (6+16)
  return Buffer.concat([header, entry, png])
}
